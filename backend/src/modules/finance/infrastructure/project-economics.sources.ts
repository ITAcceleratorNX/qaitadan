import type { EconomicsPeriodRow } from '../application/project-economics-row';
import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { pageWindow, toPage } from '../../../platform/http/page';
import { MoneyDecimal } from '../../../platform/money/money';
import {
  businessDateToUtc,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import {
  ProjectEconomicsSources,
  type ProjectEconomicsFilter,
} from '../application/project-economics.service';
import type {
  EconomicsLine,
  PeriodPlan,
} from '../domain/accruals/period-economics';

const day = utcToBusinessDate;
const PERIOD_INCLUDE = {
  project: {
    select: {
      directionId: true,
      name: true,
      direction: { select: { adwavePay: true } },
      responsible: { select: { id: true, fullName: true } },
    },
  },
  adwaveFacts: { select: { projectAmount: true } },
  contractVersion: {
    select: {
      amount: true,
      currency: true,
      fxRate: true,
      sourceProposal: { select: { id: true, sourceCalculationId: true } },
    },
  },
} as const satisfies Prisma.ProjectPeriodInclude;
type PeriodRecord = Prisma.ProjectPeriodGetPayload<{
  include: typeof PERIOD_INCLUDE;
}>;
const LINE_SELECT = {
  projectPeriodId: true,
  employeeId: true,
  kind: true,
  status: true,
  accrualMonth: true,
  amountKzt: true,
  paymentTermSnapshot: true,
} as const satisfies Prisma.AccrualSelect;
type LineRecord = Prisma.AccrualGetPayload<{ select: typeof LINE_SELECT }>;

function plannedProjects(snapshot: Prisma.JsonValue): number | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot))
    return null;
  const value = snapshot.plannedProjectsPerPerson;
  return typeof value === 'number' && value > 0 ? value : null;
}

function line(row: LineRecord): EconomicsLine {
  return {
    employeeId: row.employeeId,
    kind: row.kind,
    status: row.status,
    accrualMonth: day(row.accrualMonth),
    amountKzt: row.amountKzt?.toFixed(2) ?? null,
    plannedProjects: plannedProjects(row.paymentTermSnapshot),
  };
}

/** Договорный чек в KZT по снимку курса версии; без курса — неизвестен. */
function checkKzt(version: PeriodRecord['contractVersion']): string | null {
  if (!version) return null;
  if (version.currency === 'KZT') return version.amount.toFixed(2);
  return version.fxRate
    ? new MoneyDecimal(version.amount.toString())
        .times(version.fxRate.toString())
        .toFixed(2)
    : null;
}

/**
 * Источники экономики периода. Расчёты Sales, периоды и назначения Projects читаются
 * только на чтение: импорт этих модулей из Finance дал бы цикл (ADR-29 D1, D7).
 */
@Injectable()
export class PrismaProjectEconomicsSources extends ProjectEconomicsSources {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  private scoped(access: AccessContext) {
    return scopeWhere<Prisma.ProjectPeriodWhereInput>(
      access,
      P.PROJECT_FINANCE_READ,
      {
        direction: (ids) => ({ project: { directionId: { in: ids } } }),
        scopes: {},
      },
    );
  }

  async page(access: AccessContext, filter: ProjectEconomicsFilter) {
    const where: Prisma.ProjectPeriodWhereInput = {
      AND: [
        this.scoped(access),
        {
          projectId: filter.projectId,
          project: filter.directionId
            ? { directionId: filter.directionId }
            : undefined,
        },
      ],
    };
    const [periods, total] = await Promise.all([
      this.txHost.tx.projectPeriod.findMany({
        where,
        include: PERIOD_INCLUDE,
        orderBy: [{ startsOn: 'desc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      this.txHost.tx.projectPeriod.count({ where }),
    ]);
    return toPage(await this.rows(periods), total, filter);
  }

  async one(access: AccessContext, projectPeriodId: string) {
    const period = await this.txHost.tx.projectPeriod.findFirst({
      where: { AND: [{ id: projectPeriodId }, this.scoped(access)] },
      include: PERIOD_INCLUDE,
    });
    if (!period) throw new DomainError('NOT_FOUND');
    const [row] = await this.rows([period]);
    if (!row) throw new DomainError('NOT_FOUND');
    return row;
  }

  async startingIn(
    access: AccessContext,
    range: { directionId: string; from: BusinessDate; to: BusinessDate },
  ) {
    const periods = await this.txHost.tx.projectPeriod.findMany({
      where: {
        AND: [
          this.scoped(access),
          {
            project: { directionId: range.directionId },
            startsOn: {
              gte: businessDateToUtc(range.from),
              lte: businessDateToUtc(range.to),
            },
          },
        ],
      },
      include: PERIOD_INCLUDE,
      orderBy: [{ startsOn: 'desc' }, { id: 'asc' }],
    });
    return this.rows(periods);
  }

  async employeeNames(ids: readonly string[]) {
    const rows = await this.txHost.tx.employee.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row.fullName]));
  }

  /** Все периоды страницы — пятью запросами, без запроса на каждый период. */
  private async rows(periods: PeriodRecord[]): Promise<EconomicsPeriodRow[]> {
    if (periods.length === 0) return [];
    const proposalIds = periods.flatMap((period) => {
      const proposal = period.contractVersion?.sourceProposal;
      return proposal ? [proposal.id, proposal.sourceCalculationId ?? ''] : [];
    });
    const from = periods.reduce(
      (min, period) => (period.startsOn < min ? period.startsOn : min),
      periods[0]?.startsOn ?? new Date(),
    );
    const to = periods.reduce(
      (max, period) => (period.endsOn > max ? period.endsOn : max),
      from,
    );
    const [calculations, lines, assignments] = await Promise.all([
      this.txHost.tx.economicsCalculation.findMany({
        where: {
          OR: [
            { proposalId: { in: proposalIds.filter(Boolean) } },
            { projectPeriodId: { in: periods.map((period) => period.id) } },
          ],
        },
        orderBy: { calculatedAt: 'desc' },
      }),
      this.txHost.tx.accrual.findMany({
        where: {
          projectPeriodId: { in: periods.map((period) => period.id) },
          kind: { in: ['PROJECT_RATE', 'PER_UNIT', 'ADJUSTMENT'] },
        },
        select: LINE_SELECT,
      }),
      this.txHost.tx.projectAssignment.findMany({
        where: {
          projectId: { in: periods.map((period) => period.projectId) },
          stage: 'CONFIRMED',
        },
        select: {
          projectId: true,
          employeeId: true,
          validFrom: true,
          validTo: true,
        },
      }),
    ]);
    const salaries = await this.txHost.tx.accrual.findMany({
      where: {
        kind: 'SALARY',
        employeeId: { in: [...new Set(assignments.map((a) => a.employeeId))] },
        accrualMonth: {
          gte: businessDateToUtc(`${day(from).slice(0, 7)}-01`),
          lte: to,
        },
      },
      select: LINE_SELECT,
    });
    return periods.map((period) => {
      const proposal = period.contractVersion?.sourceProposal;
      // План — расчёт, из которого сделано КП версии договора; иначе расчёт самого КП
      const calculation =
        calculations.find(
          (row) =>
            proposal?.sourceCalculationId &&
            row.proposalId === proposal.sourceCalculationId,
        ) ??
        calculations.find(
          (row) => proposal && row.proposalId === proposal.id,
        ) ??
        calculations.find((row) => row.projectPeriodId === period.id);
      const employees = assignments.filter(
        (row) => row.projectId === period.projectId,
      );
      const ids = new Set(employees.map((row) => row.employeeId));
      return {
        projectPeriodId: period.id,
        projectId: period.projectId,
        projectName: period.project.name,
        directionId: period.project.directionId,
        seqNo: period.seqNo,
        responsible: period.project.responsible && {
          id: period.project.responsible.id,
          name: period.project.responsible.fullName,
        },
        adwave: period.project.direction.adwavePay
          ? {
              projectAmount:
                period.adwaveFacts?.projectAmount?.toFixed(2) ?? null,
            }
          : null,
        source: {
          startsOn: day(period.startsOn),
          endsOn: day(period.endsOn),
          checkKzt: checkKzt(period.contractVersion),
          plan: calculation ? plan(calculation) : null,
          lines: lines
            .filter((row) => row.projectPeriodId === period.id)
            .map(line),
          assignments: employees.map((row) => ({
            employeeId: row.employeeId,
            validFrom: day(row.validFrom),
            validTo: row.validTo && day(row.validTo),
          })),
          // Месяцы участия отбирает домен: здесь только участники проекта
          salaries: salaries.filter((row) => ids.has(row.employeeId)).map(line),
        },
      };
    });
  }
}

function plan(row: Prisma.EconomicsCalculationGetPayload<object>): PeriodPlan {
  return {
    calculationId: row.id,
    checkAmount: row.checkAmount.toFixed(2),
    fotTotal: row.fotTotal.toFixed(2),
    taxAmount: row.taxAmount.toFixed(2),
    adminShare: row.adminShare.toFixed(2),
    margin: row.margin.toFixed(2),
    marginPct: row.marginPct?.toString() ?? null,
    profile: {
      taxRate: row.taxRate.toString(),
      plannedProjectsCount: String(row.plannedProjectsCount),
      avgAgencyCheck: row.avgAgencyCheck.toString(),
      adminExpensesTotal: row.adminExpensesTotal.toString(),
    },
  };
}
