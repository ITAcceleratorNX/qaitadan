import type { BusinessDate } from '../../../../platform/time/business-date';

/** План периода: зафиксированный расчёт, из которого сделана версия договора (ADR-29 D7). */
export interface PeriodPlan {
  readonly calculationId: string;
  /** Версия финансового профиля, по которой план посчитан */
  readonly parameterSetId: string;
  readonly checkAmount: string;
  readonly fotTotal: string;
  readonly taxAmount: string;
  readonly adminShare: string;
  readonly margin: string;
  readonly marginPct: string | null;
  readonly profile: {
    readonly taxRate: string;
    readonly plannedProjectsCount: string;
    readonly avgAgencyCheck: string;
    readonly adminExpensesTotal: string;
  };
}

/** Строка общего реестра начислений, относящаяся к периоду. */
export interface EconomicsLine {
  readonly employeeId: string;
  readonly kind: string;
  readonly status: string;
  readonly accrualMonth: BusinessDate;
  readonly amountKzt: string | null;
}

export interface PeriodEconomicsSource {
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
  /** Договорный чек периода в KZT; null — суммы нет или нет курса. */
  readonly checkKzt: string | null;
  readonly plan: PeriodPlan | null;
  /** Проектные, сдельные строки и корректировки с `project_period_id` периода. */
  readonly lines: readonly EconomicsLine[];
}
