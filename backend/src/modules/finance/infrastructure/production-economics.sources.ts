import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { MoneyDecimal } from '../../../platform/money/money';
import {
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import type { AccrualPeriodState } from '../application/accrual-store';
import {
  ProductionEconomicsSources,
  type ProductionPeriodRef,
  type StoredProjectCosts,
} from '../application/production-economics-source';
import type {
  CostSlice,
  PlanTeamLine,
  StoredCost,
} from '../domain/production-economics';

const day = utcToBusinessDate;
const COST_SELECT = {
  id: true,
  version: true,
  kind: true,
  status: true,
  employeeId: true,
  projectId: true,
  projectPeriodId: true,
  assignmentId: true,
  taskAcceptanceId: true,
  accrualMonth: true,
  amountKzt: true,
  blockerCode: true,
  paymentTermSnapshot: true,
  breakdown: true,
  createdAt: true,
  updatedAt: true,
  employee: { select: { category: true } },
  adjusts: {
    select: {
      id: true,
      kind: true,
      accrualMonth: true,
      projectPeriodId: true,
      breakdown: true,
    },
  },
} as const satisfies Prisma.AccrualSelect;
type CostRecord = Prisma.AccrualGetPayload<{ select: typeof COST_SELECT }>;

const record = (value: Prisma.JsonValue) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};

function plannedProjects(snapshot: Prisma.JsonValue) {
  const value = record(snapshot).plannedProjectsPerPerson;
  return typeof value === 'number' && value > 0 ? value : null;
}

/** Отрезки договора, которые сохранил расчёт проектной ставки. */
function slices(breakdown: Prisma.JsonValue): CostSlice[] {
  const value = record(breakdown).slices;
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const s = record(item);
    return typeof s.from === 'string' &&
      typeof s.to === 'string' &&
      typeof s.workingDays === 'number' &&
      typeof s.sliceWorkingDays === 'number'
      ? [
          {
            from: s.from,
            to: s.to,
            workingDays: s.workingDays,
            sliceWorkingDays: s.sliceWorkingDays,
          },
        ]
      : [];
  });
}

/** Внешний исполнитель реестра — подряд, штатный сотрудник — ФОТ. */
const isContractor = (employee: { category: string }) =>
  employee.category === 'FREELANCER';

function cost(row: CostRecord): StoredCost[] {
  if (row.status === 'CANCELLED') return [];
  return [
    {
      id: row.id,
      version: row.version,
      kind: row.kind,
      status: row.status,
      employeeId: row.employeeId,
      contractor: isContractor(row.employee),
      periodId: row.projectPeriodId,
      assignmentId: row.assignmentId,
      acceptanceId: row.taskAcceptanceId,
      month: day(row.accrualMonth),
      amount: row.amountKzt?.toFixed(2) ?? null,
      blockerCode: row.blockerCode,
      plannedProjects: plannedProjects(row.paymentTermSnapshot),
      slices: slices(row.breakdown),
      adjusts: row.adjusts && {
        id: row.adjusts.id,
        kind: row.adjusts.kind,
        month: day(row.adjusts.accrualMonth),
        periodId: row.adjusts.projectPeriodId,
        slices: slices(row.adjusts.breakdown),
      },
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    },
  ];
}

/**
 * Источники экономики Production: только чтение. Договорный чек, план и область доступа
 * читает `ProjectEconomicsSources`, здесь — начисления 3.2, команда и разбивка плана.
 */
@Injectable()
export class PrismaProductionEconomicsSources extends ProductionEconomicsSources {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async costs(refs: readonly ProductionPeriodRef[]) {
    const result = new Map<string, StoredProjectCosts>();
    if (refs.length === 0) return result;
    const db = this.txHost.tx;
    const projectIds = [...new Set(refs.map((r) => r.projectId))];
    const from = refs.map((r) => r.startsOn).sort()[0] ?? '';
    const to =
      refs
        .map((r) => r.endsOn)
        .sort()
        .at(-1) ?? '';
    const [periods, assignments, rows] = await Promise.all([
      db.projectPeriod.findMany({
        where: { projectId: { in: projectIds } },
        select: { id: true, projectId: true, startsOn: true, endsOn: true },
        orderBy: { startsOn: 'asc' },
      }),
      db.projectAssignment.findMany({
        where: { projectId: { in: projectIds }, stage: 'CONFIRMED' },
        select: {
          id: true,
          projectId: true,
          employeeId: true,
          projectRoleId: true,
          validFrom: true,
          validTo: true,
          employee: { select: { category: true } },
        },
      }),
      db.accrual.findMany({
        where: {
          projectId: { in: projectIds },
          status: { not: 'CANCELLED' },
        },
        select: COST_SELECT,
        orderBy: [{ accrualMonth: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const salaries = await db.accrual.findMany({
      where: {
        kind: 'SALARY',
        status: { not: 'CANCELLED' },
        employeeId: { in: [...new Set(assignments.map((a) => a.employeeId))] },
        accrualMonth: {
          gte: businessDateToUtc(firstDayOfMonth(from)),
          lte: businessDateToUtc(to),
        },
      },
      select: COST_SELECT,
      orderBy: [{ accrualMonth: 'asc' }, { id: 'asc' }],
    });
    for (const projectId of projectIds) {
      const team = assignments.filter((a) => a.projectId === projectId);
      const members = new Set(team.map((a) => a.employeeId));
      result.set(projectId, {
        periods: periods
          .filter((p) => p.projectId === projectId)
          .map((p) => ({
            id: p.id,
            startsOn: day(p.startsOn),
            endsOn: day(p.endsOn),
          })),
        assignments: team.map((a) => ({
          id: a.id,
          employeeId: a.employeeId,
          contractor: isContractor(a.employee),
          roleId: a.projectRoleId,
          validFrom: day(a.validFrom),
          validTo: a.validTo && day(a.validTo),
        })),
        costs: rows
          .filter((r) => r.projectId === projectId && r.kind !== 'SALARY')
          .flatMap(cost),
        salaries: salaries
          .filter((r) => members.has(r.employeeId))
          .flatMap(cost),
      });
    }
    return result;
  }

  async planLines(calculationIds: readonly string[]) {
    const rows = await this.txHost.tx.economicsFotLine.findMany({
      where: { calculationId: { in: [...calculationIds] } },
      select: {
        calculationId: true,
        projectRoleId: true,
        participates: true,
        lineTotal: true,
        employee: { select: { category: true } },
      },
    });
    const result = new Map<string, PlanTeamLine[]>();
    for (const row of rows) {
      const lines = result.get(row.calculationId) ?? [];
      result.set(row.calculationId, lines);
      if (row.participates)
        lines.push({
          roleId: row.projectRoleId,
          contractor: row.employee && isContractor(row.employee),
          total: row.lineTotal.toString(),
        });
    }
    return result;
  }

  async adminSalaries(parameterSetIds: readonly string[]) {
    const rows = await this.txHost.tx.adminExpenseItem.findMany({
      where: {
        parameterSetId: { in: [...parameterSetIds] },
        employeeId: { not: null },
      },
      select: { parameterSetId: true, employeeId: true, monthlyAmount: true },
    });
    const result = new Map<string, Map<string, string>>();
    for (const row of rows) {
      if (!row.employeeId) continue;
      const own = result.get(row.parameterSetId) ?? new Map<string, string>();
      result.set(row.parameterSetId, own);
      own.set(
        row.employeeId,
        new MoneyDecimal(own.get(row.employeeId) ?? 0)
          .plus(row.monthlyAmount.toString())
          .toFixed(2),
      );
    }
    return result;
  }

  async monthStatuses(months: readonly BusinessDate[]) {
    const rows = await this.txHost.tx.accrualPeriod.findMany({
      where: { month: { in: months.map(businessDateToUtc) } },
      select: { month: true, status: true },
    });
    return new Map(
      rows.map((r): [BusinessDate, AccrualPeriodState] => [
        day(r.month),
        r.status,
      ]),
    );
  }

  async details(accrualIds: readonly string[]) {
    const rows = await this.txHost.tx.accrual.findMany({
      where: { id: { in: [...accrualIds] } },
      select: {
        id: true,
        quantity: true,
        unitRate: true,
        comment: true,
        taskAcceptance: { select: { taskId: true } },
      },
    });
    return new Map(
      rows.map((r) => [
        r.id,
        {
          quantity: r.quantity?.toString() ?? null,
          unitRate: r.unitRate?.toFixed(2) ?? null,
          comment: r.comment,
          taskId: r.taskAcceptance?.taskId ?? null,
        },
      ]),
    );
  }

  async roleNames(ids: readonly string[]) {
    const rows = await this.txHost.tx.projectRole.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  directions(id?: string) {
    return this.txHost.tx.direction.findMany({
      where: { adwavePay: false, isActive: true, ...(id ? { id } : {}) },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
  }

  async unlinked(from: BusinessDate, to: BusinessDate) {
    const { _count, _sum } = await this.txHost.tx.accrual.aggregate({
      where: {
        projectId: null,
        kind: { not: 'SALARY' },
        status: { not: 'CANCELLED' },
        accrualMonth: {
          gte: businessDateToUtc(firstDayOfMonth(from)),
          lte: businessDateToUtc(to),
        },
      },
      _count: { _all: true },
      _sum: { amountKzt: true },
    });
    return { count: _count._all, amount: _sum.amountKzt?.toFixed(2) ?? '0.00' };
  }
}
