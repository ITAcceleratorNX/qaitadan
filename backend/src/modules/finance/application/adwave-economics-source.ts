import type { BusinessDate } from '../../../platform/time/business-date';
import type { PeriodPlan } from '../domain/accruals/period-economics';
import type { CostData, PeriodSpan } from '../domain/adwave-economics';
import type { RefreshState } from './adwave-payroll-refresh-query';

export interface AdwavePeriodRef extends PeriodSpan {
  readonly directionId: string;
}

export interface EconomicsRun {
  readonly id: string;
  readonly month: BusinessDate;
  readonly version: number;
  readonly createdAt: Date;
  readonly state: RefreshState;
  readonly statementId: string | null;
  readonly statementStatus: string | null;
  readonly refunds: readonly {
    readonly periodId: string;
    readonly amount: string;
  }[];
}

export interface AdwaveCostSource {
  readonly data: CostData;
  readonly runs: ReadonlyMap<string, EconomicsRun>;
}

export interface FallbackProfile {
  readonly parameterSetId: string;
  readonly profile: PeriodPlan['profile'];
}

/** ACTIVE — действующие расчёты; PREVIOUS — прежние с другим результатом («было») */
export type CostVersion = 'ACTIVE' | 'PREVIOUS';

/** Начисления AdWave для экономики договорных периодов (ТЗ 2.6). */
export abstract class AdwaveEconomicsSources {
  abstract load(
    refs: readonly AdwavePeriodRef[],
    version?: CostVersion,
  ): Promise<ReadonlyMap<string, AdwaveCostSource>>;
  abstract profile(
    directionId: string,
    on: BusinessDate,
  ): Promise<FallbackProfile | null>;
}
