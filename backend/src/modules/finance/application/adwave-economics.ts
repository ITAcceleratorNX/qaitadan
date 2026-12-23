import { Injectable } from '@nestjs/common';
import type { BusinessDate } from '../../../platform/time/business-date';
import type { PeriodEconomicsSource } from '../domain/accruals/period-economics';
import { planDeviation } from '../domain/accruals/plan-deviation';
import {
  adwaveEconomics,
  periodCosts,
  type CostLine,
  type CostProblem,
  type PeriodCosts,
} from '../domain/adwave-economics';
import {
  AdwaveEconomicsSources,
  type AdwaveCostSource,
  type FallbackProfile,
} from './adwave-economics-source';
import type { RefreshState } from './adwave-payroll-refresh-query';
import type { EconomicsPeriodRow } from './project-economics-row';

/** Насколько свежи суммы периода: худшее из состояний его расчётов. */
const WORST: readonly RefreshState[] = ['FAILED', 'UPDATING', 'STALE'];

export interface AdwaveEconomicsState {
  /** CURRENT — по последним данным; LOCKED — все месяцы утверждены или закрыты */
  readonly freshness: RefreshState;
  readonly updatedAt: string | null;
  /** Все строки ФОТ, включая доли окладов, — по утверждённым ведомостям и переносам */
  readonly confirmed: boolean;
  readonly runs: readonly {
    readonly runId: string;
    readonly month: BusinessDate;
    readonly version: number;
    readonly state: RefreshState;
    readonly statementId: string | null;
    readonly statementStatus: string | null;
  }[];
  readonly checkSource: 'CONTRACT' | 'PERIOD_FACTS' | null;
  readonly profileSource: 'PLAN' | 'PARAMETERS' | null;
  readonly parameterSetId: string | null;
  readonly problems: readonly CostProblem[];
  /** Возврат клиенту при расторжении: отдельно от ФОТ */
  readonly refundKzt: string | null;
}

/** Экономика периода AdWave: начисления 2.2 вместо строк общего реестра (ТЗ 2.6). */
@Injectable()
export class AdwaveEconomics {
  constructor(private readonly sources: AdwaveEconomicsSources) {}

  async views(rows: readonly EconomicsPeriodRow[]) {
    const own = rows.filter((r) => r.adwave);
    const refs = own.map((r) => ({
      id: r.projectPeriodId,
      projectId: r.projectId,
      directionId: r.directionId,
      startsOn: r.source.startsOn,
      endsOn: r.source.endsOn,
    }));
    const sources = await this.sources.load(refs);
    const result = new Map<string, Awaited<ReturnType<typeof this.view>>>();
    // Профиль без плана зависит только от направления и даты: один запрос на пару
    const profiles = new Map<string, Promise<FallbackProfile | null>>();
    const profile = (directionId: string, on: BusinessDate) => {
      const key = `${directionId}/${on}`;
      const found = profiles.get(key) ?? this.sources.profile(directionId, on);
      profiles.set(key, found);
      return found;
    };
    for (const row of own) {
      const source = sources.get(row.projectPeriodId);
      if (source)
        result.set(row.projectPeriodId, await this.view(row, source, profile));
    }
    return result;
  }

  private async view(
    row: EconomicsPeriodRow,
    source: AdwaveCostSource,
    profile: AdwaveEconomicsSources['profile'],
  ) {
    const { plan, startsOn, endsOn } = row.source;
    const costs = periodCosts(
      {
        id: row.projectPeriodId,
        projectId: row.projectId,
        startsOn,
        endsOn,
      },
      source.data,
    );
    const fallback = plan ? null : await profile(row.directionId, startsOn);
    const checkKzt = row.source.checkKzt ?? row.adwave?.projectAmount ?? null;
    const extra = generalLines(row.source.lines);
    const lines: CostLine[] = [...costs.lines, ...extra.lines];
    const actual = adwaveEconomics({
      checkKzt,
      profile: plan?.profile ?? fallback?.profile ?? null,
      lines,
      gaps: [
        ...new Set([
          ...costs.problems.map((p) => p.code),
          ...(extra.needsReview ? (['LINES_NEED_REVIEW'] as const) : []),
        ]),
      ],
    });
    return {
      checkKzt,
      actual,
      deviation: planDeviation(plan, actual),
      /** Все строки ФОТ периода: их сумма — известная часть ФОТ */
      lines,
      state: this.state(row, source, costs, {
        confirmed: lines.every((l) => l.confirmed),
        checkSource: row.source.checkKzt
          ? 'CONTRACT'
          : checkKzt
            ? 'PERIOD_FACTS'
            : null,
        profileSource: plan ? 'PLAN' : fallback ? 'PARAMETERS' : null,
        parameterSetId: fallback?.parameterSetId ?? null,
      }),
    };
  }

  private state(
    row: EconomicsPeriodRow,
    source: AdwaveCostSource,
    costs: PeriodCosts,
    origin: Pick<
      AdwaveEconomicsState,
      'confirmed' | 'checkSource' | 'profileSource' | 'parameterSetId'
    >,
  ): AdwaveEconomicsState {
    const runs = costs.runIds.flatMap((id) => source.runs.get(id) ?? []);
    const states = runs.map((r) => r.state);
    const refund = [...source.runs.values()]
      .flatMap((r) => r.refunds)
      .find((r) => r.periodId === row.projectPeriodId);
    return {
      freshness:
        states.length === 0
          ? 'NOT_CALCULATED'
          : (WORST.find((s) => states.includes(s)) ??
            (states.every((s) => s === 'LOCKED') ? 'LOCKED' : 'CURRENT')),
      updatedAt:
        runs
          .map((r) => r.createdAt.toISOString())
          .sort()
          .at(-1) ?? null,
      runs: runs.map((r) => ({
        runId: r.id,
        month: r.month,
        version: r.version,
        state: r.state,
        statementId: r.statementId,
        statementStatus: r.statementStatus,
      })),
      ...origin,
      problems: costs.problems,
      refundKzt: refund?.amount ?? null,
    };
  }
}

/**
 * Строки общего реестра, которые 2.2 не считает: сдельная оплата за приёмку и общие
 * корректировки. Проектные ставки и оклады AdWave общий расчёт не создаёт.
 */
function generalLines(rows: PeriodEconomicsSource['lines']) {
  const own = rows.filter(
    (r) =>
      (r.kind === 'PER_UNIT' || r.kind === 'ADJUSTMENT') &&
      r.status !== 'CANCELLED',
  );
  return {
    needsReview: own.some((r) => r.status === 'NEEDS_REVIEW'),
    lines: own.flatMap((r) =>
      r.amountKzt === null || r.status === 'NEEDS_REVIEW'
        ? []
        : [
            {
              kind: 'ADJUSTMENT' as const,
              month: r.accrualMonth,
              employeeId: r.employeeId,
              amount: r.amountKzt,
              confirmed: r.status !== 'DRAFT',
              runId: null,
            },
          ],
    ),
  };
}
