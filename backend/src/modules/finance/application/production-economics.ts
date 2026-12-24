import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { BusinessDate } from '../../../platform/time/business-date';
import { inKzt } from '../domain/accruals/accrual-line';
import { calculateMonth } from '../domain/accruals/month-calculation';
import { previewMonth } from '../domain/accruals/month-preview';
import {
  compareRoles,
  costsByMonth,
  lateAdjustments,
  participates,
  periodMonths,
  productionCosts,
  productionDeviation,
  productionEconomics,
  productionPlan,
  separateBonuses,
  type MissingCost,
  type ProductionCosts,
  type ProjectCostData,
} from '../domain/production-economics';
import {
  AdwaveEconomicsSources,
  type FallbackProfile,
} from './adwave-economics-source';
import type { RefreshState } from './adwave-payroll-refresh-query';
import { AccrualPeriodStore } from './accrual-period-store';
import {
  ProductionEconomicsSources,
  type StoredProjectCosts,
} from './production-economics-source';
import type { EconomicsPeriodRow } from './project-economics-row';

/** Месяцы, в которых сохранённые начисления отстают от текущих условий и команды. */
interface MonthCheck {
  readonly missing: readonly MissingCost[];
  readonly outdated: ReadonlySet<string>;
}

export type ProductionView =
  Awaited<ReturnType<ProductionEconomics['views']>> extends Map<string, infer V>
    ? V
    : never;

/**
 * Экономика периода Production (ТЗ 3.4): один расчёт для карточки, сводки и Excel. Суммы
 * берутся из начислений 3.2 на том же снимке базы; ничего не записывается, поэтому повтор
 * запроса расходов не удваивает.
 */
@Injectable()
export class ProductionEconomics {
  constructor(
    private readonly sources: ProductionEconomicsSources,
    private readonly months: AccrualPeriodStore,
    // Профиль на дату без плана выбирается одинаково для всех направлений
    private readonly profiles: AdwaveEconomicsSources,
  ) {}

  async views(rows: readonly EconomicsPeriodRow[]) {
    const own = rows.filter((r) => !r.adwave);
    const months = [
      ...new Set(own.flatMap((r) => periodMonths(r.source))),
    ].sort();
    const fallback = await this.fallbackProfiles(own);
    const setOf = (r: EconomicsPeriodRow) =>
      r.source.plan?.parameterSetId ??
      fallback.get(r.projectPeriodId)?.parameterSetId ??
      null;
    const costs = await this.sources.costs(
      own.map((r) => ({
        id: r.projectPeriodId,
        projectId: r.projectId,
        startsOn: r.source.startsOn,
        endsOn: r.source.endsOn,
      })),
    );
    const planLines = await this.sources.planLines(
      own.flatMap((r) => r.source.plan?.calculationId ?? []),
    );
    const adminSalaries = await this.sources.adminSalaries([
      ...new Set(own.flatMap((r) => setOf(r) ?? [])),
    ]);
    const statuses = await this.sources.monthStatuses(months);
    const checks = new Map<BusinessDate, MonthCheck>();
    for (const month of months) checks.set(month, await this.check(month));

    return new Map(
      own.flatMap((row) => {
        const stored = costs.get(row.projectId);
        if (!stored) return [];
        const parameterSetId = setOf(row);
        const data: ProjectCostData = {
          ...stored,
          missing: periodMonths(row.source).flatMap(
            (m) => checks.get(m)?.missing ?? [],
          ),
          adminSalaries:
            adminSalaries.get(parameterSetId ?? '') ??
            new Map<string, string>(),
        };
        const { plan } = row.source;
        const lines = plan ? (planLines.get(plan.calculationId) ?? []) : null;
        const profile =
          plan?.profile ?? fallback.get(row.projectPeriodId)?.profile ?? null;
        const period = {
          id: row.projectPeriodId,
          startsOn: row.source.startsOn,
          endsOn: row.source.endsOn,
        };
        const detail = productionCosts(period, data);
        const figures = productionEconomics({
          checkKzt: row.source.checkKzt,
          profile,
          costs: detail,
        });
        const planned = plan && lines ? productionPlan(plan, lines) : null;
        const state = {
          freshness: freshness(period, stored, checks, detail),
          updatedAt: updatedAt(stored, detail),
          months: periodMonths(period).map((month) => ({
            month,
            status: statuses.get(month) ?? null,
          })),
          profileSource: plan
            ? ('PLAN' as const)
            : parameterSetId
              ? ('PARAMETERS' as const)
              : null,
          parameterSetId,
          profile,
        };
        const content = {
          period,
          figures,
          plan: plan && { id: plan.calculationId, planned },
          lines: detail.lines,
          problems: detail.problems,
          state,
        };
        return [
          [
            row.projectPeriodId,
            {
              ...content,
              plan: planned,
              deviation:
                planned && productionDeviation(planned, figures.values),
              costs: detail,
              roles: compareRoles(lines, detail),
              byMonth: costsByMonth(detail),
              late: lateAdjustments(detail),
              bonuses: separateBonuses(detail),
              version: createHash('sha256')
                .update(JSON.stringify(content))
                .digest('hex')
                .slice(0, 32),
            },
          ] as const,
        ];
      }),
    );
  }

  /** Версия профиля на дату начала периода — только там, где закреплённого плана нет. */
  private async fallbackProfiles(rows: readonly EconomicsPeriodRow[]) {
    const known = new Map<string, FallbackProfile | null>();
    const result = new Map<string, FallbackProfile | null>();
    for (const row of rows) {
      if (row.source.plan) continue;
      const key = `${row.directionId}/${row.source.startsOn}`;
      if (!known.has(key))
        known.set(
          key,
          await this.profiles.profile(row.directionId, row.source.startsOn),
        );
      result.set(row.projectPeriodId, known.get(key) ?? null);
    }
    return result;
  }

  /**
   * Сверка месяца с расчётом 3.2 без записи: чего в нём ещё нет и какие черновики отстали
   * от условий, команды или дат договора. Подтверждённые строки не трогаются: их правят
   * корректировкой.
   */
  private async check(month: BusinessDate): Promise<MonthCheck> {
    const [sources, stored] = [
      await this.months.sources(month),
      await this.months.monthLines(month),
    ];
    const items = previewMonth(
      calculateMonth(sources).map((c) => ({
        ...c,
        line: inKzt(c.line, null).line,
      })),
      stored,
    );
    return {
      missing: items.flatMap(({ outcome, calculated }) =>
        outcome === 'NEW' && calculated
          ? [
              {
                kind:
                  calculated.line.kind === 'SALARY'
                    ? ('SALARY' as const)
                    : ('PROJECT_RATE' as const),
                month,
                employeeId: calculated.employeeId,
                assignmentId: calculated.assignmentId,
              },
            ]
          : [],
      ),
      outdated: new Set(
        items.flatMap(({ outcome, stored: row }) =>
          row && (outcome === 'CHANGED' || outcome === 'STALE') ? [row.id] : [],
        ),
      ),
    };
  }
}

/** Строки, от которых зависит период, в том числе ещё не посчитанные. */
function related(
  period: { id: string; startsOn: BusinessDate; endsOn: BusinessDate },
  stored: StoredProjectCosts,
  costs: ProductionCosts,
) {
  const used = new Set(costs.lines.map((l) => l.accrualId));
  return [
    ...stored.costs.filter((c) => c.periodId === period.id || used.has(c.id)),
    ...stored.salaries.filter((s) =>
      stored.assignments.some(
        (a) =>
          a.employeeId === s.employeeId &&
          periodMonths(period).includes(s.month) &&
          participates(a, period, s.month),
      ),
    ),
  ];
}

function freshness(
  period: { id: string; startsOn: BusinessDate; endsOn: BusinessDate },
  stored: StoredProjectCosts,
  checks: ReadonlyMap<BusinessDate, MonthCheck>,
  costs: ProductionCosts,
): RefreshState {
  const rows = related(period, stored, costs);
  if (rows.length === 0) return 'NOT_CALCULATED';
  if (rows.some((r) => checks.get(r.month)?.outdated.has(r.id))) return 'STALE';
  return rows.every((r) => r.status === 'APPROVED') ? 'LOCKED' : 'CURRENT';
}

function updatedAt(stored: StoredProjectCosts, costs: ProductionCosts) {
  const used = new Set(costs.lines.map((l) => l.accrualId));
  return (
    [...stored.costs, ...stored.salaries]
      .filter((c) => used.has(c.id))
      .map((c) => c.updatedAt)
      .sort()
      .at(-1) ?? null
  );
}
