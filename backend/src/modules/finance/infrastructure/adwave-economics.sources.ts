import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { MoneyDecimal } from '../../../platform/money/money';
import {
  addDays,
  addMonths,
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import {
  AdwaveEconomicsSources,
  type AdwaveCostSource,
  type AdwavePeriodRef,
  type CostVersion,
  type FallbackProfile,
} from '../application/adwave-economics-source';
import { freshnessOf } from '../application/adwave-payroll-refresh-query';
import type { CostData, CostRun } from '../domain/adwave-economics';
import { ADWAVE_ROLES } from '../domain/adwave-scheme';

const day = utcToBusinessDate;
const RUN_SELECT = {
  id: true,
  directionId: true,
  month: true,
  version: true,
  staleAt: true,
  totals: true,
  createdAt: true,
  resultHash: true,
  employees: {
    select: {
      employeeId: true,
      salary: true,
      salaryDetail: true,
      adjustmentIds: true,
      issues: true,
    },
  },
} as const satisfies Prisma.AdwavePayrollRunSelect;

interface StoredIssue {
  code: string;
  periodId?: string;
  assignmentId?: string;
}
interface SalaryDetail {
  projectIds?: string[];
  issue?: { code: string };
}

/**
 * Начисления AdWave для экономики периодов: действующие расчёты месяцев, их части и
 * пропуски, закреплённые переносы, проектные поправки и условия тимлидов. Только чтение.
 */
@Injectable()
export class PrismaAdwaveEconomicsSources extends AdwaveEconomicsSources {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  /**
   * Все периоды — одним набором запросов на направление. PREVIOUS — те же данные, но
   * вместо действующего расчёта месяца прежний с другим результатом: суммы «было».
   */
  async load(
    refs: readonly AdwavePeriodRef[],
    version: CostVersion = 'ACTIVE',
  ) {
    const result = new Map<string, AdwaveCostSource>();
    for (const directionId of new Set(refs.map((r) => r.directionId))) {
      const own = refs.filter((r) => r.directionId === directionId);
      const source = await this.direction(directionId, own, version);
      for (const ref of own) result.set(ref.id, source);
    }
    return result;
  }

  private async direction(
    directionId: string,
    refs: readonly AdwavePeriodRef[],
    version: CostVersion,
  ): Promise<AdwaveCostSource> {
    const db = this.txHost.tx;
    const projectIds = [...new Set(refs.map((r) => r.projectId))];
    const periodIds = refs.map((r) => r.id);
    const from = firstDayOfMonth(
      refs.reduce(
        (min, r) => (r.startsOn < min ? r.startsOn : min),
        refs[0]?.startsOn ?? '9999-12-01',
      ),
    );
    const [
      active,
      statements,
      jobs,
      carryovers,
      adjustments,
      leads,
      periods,
      outsiders,
    ] = await Promise.all([
      db.adwavePayrollRun.findMany({
        // Поздняя поправка бывает в месяце после окончания периода
        where: {
          directionId,
          status: { not: 'SUPERSEDED' },
          month: { gte: businessDateToUtc(from) },
        },
        select: RUN_SELECT,
        orderBy: { month: 'asc' },
      }),
      db.adwavePayrollStatement.findMany({
        where: { directionId, month: { gte: businessDateToUtc(from) } },
        select: { id: true, month: true, status: true, runId: true },
      }),
      db.adwavePayrollRefresh.findMany({
        where: { directionId, month: { gte: businessDateToUtc(from) } },
        select: { month: true, state: true },
      }),
      db.adwavePayrollCarryover.findMany({
        where: { periodId: { in: periodIds } },
      }),
      db.adwavePayAdjustment.findMany({
        where: { directionId, projectId: { in: projectIds } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      db.projectAssignment.findMany({
        where: {
          projectId: { in: projectIds },
          stage: 'CONFIRMED',
          projectRole: { code: 'TEAM_LEAD' },
        },
        select: {
          projectId: true,
          employeeId: true,
          validFrom: true,
          validTo: true,
        },
      }),
      db.projectPeriod.findMany({
        where: { projectId: { in: projectIds } },
        select: { id: true, projectId: true, startsOn: true, endsOn: true },
      }),
      this.outsiders(projectIds),
    ]);
    const runs =
      version === 'PREVIOUS'
        ? await this.previous(directionId, active)
        : active;
    const runIds = runs.map((r) => r.id);
    const [parts, planned] = await Promise.all([
      db.adwavePayrollPart.findMany({
        where: { runId: { in: runIds }, periodId: { in: periodIds } },
        orderBy: [{ month: 'asc' }, { fromDay: 'asc' }],
      }),
      this.plannedProjects(directionId, projectIds, runs),
    ]);
    const statementOf = new Map(statements.map((s) => [day(s.month), s]));
    const jobOf = new Map(jobs.map((j) => [day(j.month), j.state]));
    const locked = (month: BusinessDate) =>
      ['APPROVED', 'CLOSED'].includes(statementOf.get(month)?.status ?? '');
    return {
      data: {
        runs: runs.map((r): CostRun => ({
          id: r.id,
          month: day(r.month),
          locked: locked(day(r.month)),
          adjustmentIds: new Set(r.employees.flatMap((e) => e.adjustmentIds)),
          salaries: r.employees.flatMap((e) => {
            const detail = e.salaryDetail as SalaryDetail | null;
            return detail?.projectIds?.some((id) => projectIds.includes(id))
              ? [
                  {
                    employeeId: e.employeeId,
                    amount: e.salary.toString(),
                    projectIds: detail.projectIds,
                    issue: detail.issue?.code ?? null,
                  },
                ]
              : [];
          }),
        })),
        parts: parts.map((p) => ({
          runId: p.runId,
          periodId: p.periodId,
          assignmentId: p.assignmentId,
          employeeId: p.employeeId,
          month: day(p.month),
          amount: p.amount.toString(),
        })),
        issues: runs.flatMap((r) =>
          r.employees.flatMap((e) =>
            (e.issues as unknown as StoredIssue[]).flatMap((i) =>
              i.periodId && i.assignmentId && periodIds.includes(i.periodId)
                ? [
                    {
                      runId: r.id,
                      periodId: i.periodId,
                      assignmentId: i.assignmentId,
                      employeeId: e.employeeId,
                      code: i.code,
                    },
                  ]
                : [],
            ),
          ),
        ),
        carryovers: carryovers.map((c) => ({
          periodId: c.periodId,
          assignmentId: c.assignmentId,
          employeeId: c.employeeId,
          month: day(c.targetMonth),
          amount: c.amount.toString(),
        })),
        adjustments: adjustments.flatMap((a) =>
          a.projectId
            ? [
                {
                  id: a.id,
                  projectId: a.projectId,
                  employeeId: a.employeeId,
                  month: day(a.targetMonth),
                  kind: a.kind,
                  amount: a.amount.toString(),
                },
              ]
            : [],
        ),
        leads: leads.map((l) => ({
          projectId: l.projectId ?? '',
          employeeId: l.employeeId,
          validFrom: day(l.validFrom),
          lastDay: l.validTo && addDays(day(l.validTo), -1),
        })),
        outsiders,
        plannedProjects: planned,
        periods: periods.map((p) => ({
          ...p,
          startsOn: day(p.startsOn),
          endsOn: day(p.endsOn),
        })),
      },
      runs: new Map(
        runs.map((r) => {
          const month = day(r.month);
          const statement = statementOf.get(month) ?? null;
          return [
            r.id,
            {
              id: r.id,
              month,
              version: r.version,
              createdAt: r.createdAt,
              state: freshnessOf({
                hasRun: true,
                stale: r.staleAt !== null,
                locked: locked(month),
                jobState: jobOf.get(month) ?? null,
              }),
              statementId: statement?.id ?? null,
              statementStatus: statement?.status ?? null,
              refunds:
                (
                  r.totals as {
                    refunds?: { periodId: string; amount: string }[];
                  }
                ).refunds ?? [],
            },
          ] as const;
        }),
      ),
    };
  }

  /**
   * Подтверждённые участники, которых не считает ни 2.2 (роль вне ADWAVE_ROLES), ни
   * приёмка (нет сдельных условий), и периоды, где строка общего реестра уже есть.
   */
  private async outsiders(
    projectIds: string[],
  ): Promise<CostData['outsiders']> {
    const db = this.txHost.tx;
    const rows = await db.projectAssignment.findMany({
      where: {
        projectId: { in: projectIds },
        stage: 'CONFIRMED',
        projectRole: { code: { notIn: [...ADWAVE_ROLES] } },
        terms: { none: { paymentTerm: { scheme: 'PER_UNIT' } } },
      },
      select: {
        id: true,
        projectId: true,
        employeeId: true,
        validFrom: true,
        validTo: true,
      },
      orderBy: [{ validFrom: 'asc' }, { id: 'asc' }],
    });
    if (rows.length === 0) return [];
    const accruals = await db.accrual.findMany({
      where: {
        projectId: { in: projectIds },
        employeeId: { in: rows.map((r) => r.employeeId) },
        kind: { in: ['PER_UNIT', 'ADJUSTMENT'] },
        status: { not: 'CANCELLED' },
        projectPeriodId: { not: null },
      },
      select: { projectId: true, employeeId: true, projectPeriodId: true },
    });
    return rows.map((r) => ({
      projectId: r.projectId ?? '',
      employeeId: r.employeeId,
      assignmentId: r.id,
      validFrom: day(r.validFrom),
      lastDay: r.validTo && addDays(day(r.validTo), -1),
      coveredPeriodIds: accruals.flatMap((a) =>
        a.projectId === r.projectId &&
        a.employeeId === r.employeeId &&
        a.projectPeriodId
          ? [a.projectPeriodId]
          : [],
      ),
    }));
  }

  /** Последний прежний расчёт месяца, результат которого отличался от действующего. */
  private async previous(
    directionId: string,
    active: readonly { month: Date; resultHash: string | null }[],
  ) {
    const db = this.txHost.tx;
    const old = await db.adwavePayrollRun.findMany({
      where: {
        directionId,
        status: 'SUPERSEDED',
        month: { in: active.map((r) => r.month) },
      },
      select: { id: true, month: true, resultHash: true },
      orderBy: { createdAt: 'desc' },
    });
    const ids = active.flatMap(
      (run) =>
        old.find(
          (o) =>
            day(o.month) === day(run.month) && o.resultHash !== run.resultHash,
        )?.id ?? [],
    );
    return db.adwavePayrollRun.findMany({
      where: { id: { in: ids } },
      select: RUN_SELECT,
      orderBy: { month: 'asc' },
    });
  }

  /**
   * Плановое число проектов из условий тимлида, действовавших в месяце: последняя версия,
   * начавшаяся не позже его конца и не законченная до его начала.
   */
  private async plannedProjects(
    directionId: string,
    projectIds: readonly string[],
    runs: readonly Prisma.AdwavePayrollRunGetPayload<{
      select: typeof RUN_SELECT;
    }>[],
  ) {
    const employees = new Set(
      runs.flatMap((r) =>
        r.employees
          .filter((e) =>
            (e.salaryDetail as SalaryDetail | null)?.projectIds?.some((id) =>
              projectIds.includes(id),
            ),
          )
          .map((e) => e.employeeId),
      ),
    );
    const terms = await this.txHost.tx.adwaveEmployeeTerm.findMany({
      where: {
        directionId,
        employeeId: { in: [...employees] },
        // eslint-disable-next-line no-restricted-syntax -- это роль в проекте (project_roles), а не роль доступа
        role: { code: 'TEAM_LEAD' },
      },
      select: {
        employeeId: true,
        validFrom: true,
        validTo: true,
        plannedProjects: true,
      },
      orderBy: { validFrom: 'desc' },
    });
    return (employeeId: string, month: BusinessDate) =>
      terms.find(
        (t) =>
          t.employeeId === employeeId &&
          day(t.validFrom) < addMonths(month, 1) &&
          (t.validTo === null || day(t.validTo) > month),
      )?.plannedProjects ?? null;
  }

  /** Версия финансового профиля на дату начала периода, когда у периода нет плана. */
  async profile(
    directionId: string,
    on: BusinessDate,
  ): Promise<FallbackProfile | null> {
    const at = businessDateToUtc(on);
    const rows = await this.txHost.tx.financialParameterSet.findMany({
      where: {
        AND: [
          { OR: [{ directionId }, { directionId: null }] },
          { OR: [{ effectiveTo: null }, { effectiveTo: { gte: at } }] },
        ],
        status: { not: 'DRAFT' },
        effectiveFrom: { lte: at },
      },
      include: { adminItems: { select: { monthlyAmount: true } } },
      orderBy: { effectiveFrom: 'desc' },
    });
    const row = rows.find((r) => r.directionId === directionId) ?? rows[0];
    if (!row) return null;
    return {
      parameterSetId: row.id,
      profile: {
        taxRate: row.taxRate.toString(),
        plannedProjectsCount: String(row.plannedProjectsCount),
        avgAgencyCheck: row.avgAgencyCheck.toString(),
        adminExpensesTotal: row.adminItems
          .reduce(
            (sum, item) => sum.plus(item.monthlyAmount.toString()),
            new MoneyDecimal(0),
          )
          .toFixed(2),
      },
    };
  }
}
