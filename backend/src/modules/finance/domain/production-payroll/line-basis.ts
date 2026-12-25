import type { EnumCode } from '../../../directory';
import type { BusinessDate } from '../../../../platform/time/business-date';
import type { BreakdownDetails } from '../accruals/accrual-line';
import type { PayPercent, PercentChoice } from '../pay-percent';
import type { PayrollGap } from '../payroll-components';
import type { BasisCarryover } from './carried';
import type { DivergenceReason } from './run-lines';
import type { AdjustmentSource, CommissionSource, DateRange } from './types';

/** Позиция объёма: договорный план и личный план с принятым за тот же отрезок. */
export interface BasisVolume {
  readonly itemName: string;
  readonly plan: string | null;
  readonly accepted: string;
  /** Доля плана и приёмки расчётного месяца — у ставки за месяц. */
  readonly monthPlan: string | null;
  readonly acceptedInMonth: string | null;
}
export interface BasisPercent {
  /** null — источник процента не выбран. */
  readonly source: EnumCode<'payPercentSource'> | null;
  /** Измеренное значение без обрезки, в процентных пунктах. */
  readonly measured: string | null;
  /** На сколько умножена ставка; null — посчитать нельзя. */
  readonly payable: string | null;
  readonly overLimitRule: EnumCode<'overLimitRule'> | null;
  /** Причина решения по назначению, если оно заменило правило условий. */
  readonly choiceReason: string | null;
}
/** Часть ставки за договорный период, которая приходится на месяц. */
export interface RateMonth extends DateRange {
  /** Первое число месяца. */
  readonly month: BusinessDate;
  /** null — период целиком внутри месяца. */
  readonly workingDays: number | null;
  readonly amount: string;
}
export interface BasisSalaryPart extends DateRange {
  readonly paymentTermId: string;
  readonly fixedAmount: string | null;
  readonly workingDays: number | null;
  readonly wholeDays: number | null;
}
export interface BasisCommission {
  readonly base: EnumCode<'commissionBase'> | null;
  readonly baseAmount: string | null;
  readonly percent: string | null;
  readonly event: EnumCode<'commissionEvent'> | null;
  readonly eventOn: BusinessDate | null;
  /** Сумма договора: подсказка, пока база не подтверждена. */
  readonly contractAmount: string | null;
  readonly isProlongation: boolean;
}

/**
 * Входные значения строки (ТЗ 3.2 §6): из них экран составляет объяснение, а этап 3.3 видит, на
 * чём держится сумма. Лишнего для вида строки здесь нет: поля равны null или пусты.
 */
export interface LineBasis {
  readonly formula: string;
  readonly scheme: EnumCode<'paymentScheme'> | null;
  /** Ставка за проект или единицу, оклад — в валюте условий. */
  readonly rate: string | null;
  readonly rateBasis: EnumCode<'paymentRateBasis'> | null;
  readonly currency: string;
  readonly amountInCurrency: string | null;
  readonly fxRate: string | null;
  readonly fxRateDate: BusinessDate | null;
  readonly quantity: string | null;
  /** Договорный период и его часть, за которую начислена строка. */
  readonly period: DateRange | null;
  readonly part: DateRange | null;
  /** Рабочие дни части и целого; null — часть и есть целое. */
  readonly workingDays: number | null;
  readonly wholeDays: number | null;
  /** Ставка за договорный период по месяцам; у остальных строк пусто. */
  readonly months: readonly RateMonth[];
  /** Сумму закрепило закрытие прошлого месяца, новый расчёт дал бы другую; null — совпадают. */
  readonly carryover: BasisCarryover | null;
  readonly percent: BasisPercent | null;
  readonly volumes: readonly BasisVolume[];
  readonly acceptedOn: BusinessDate | null;
  /** Номер ролика в принятой работе и его длительность. */
  readonly unitNo: number | null;
  readonly durationSeconds: number | null;
  readonly salaryParts: readonly BasisSalaryPart[];
  /** Сумма оклада, которую внёс финансист. */
  readonly enteredAmount: string | null;
  readonly commission: BasisCommission | null;
  readonly adjustment: {
    readonly amount: string;
    readonly reason: string;
    readonly sourceKey: string | null;
  } | null;
  /** Подходящие версии условий, между которыми выбирает человек. */
  readonly candidateTermIds: readonly string[];
}

export interface LineDivergence {
  readonly reason: DivergenceReason;
  readonly gaps: readonly PayrollGap[];
}

/** Поля снимка: их набор зависит от вида строки и от версии формулы, поэтому все необязательны. */
type Snapshot = Partial<{
  formula: string;
  scheme: LineBasis['scheme'];
  rate: string | null;
  unitRate: string | null;
  fixedAmount: string | null;
  rateBasis: LineBasis['rateBasis'];
  overLimitRule: BasisPercent['overLimitRule'];
  currency: string;
  amountInCurrency: string | null;
  fxRate: string;
  fxRateDate: BusinessDate;
  quantity: string | null;
  period: DateRange;
  months: readonly RateMonth[];
  carryover: BasisCarryover;
  part: DateRange;
  workingDays: number | null;
  wholeDays: number | null;
  percent: PayPercent | string | null;
  percentChoice: PercentChoice | null;
  volumes: readonly {
    itemName: string;
    personalPlan: string | null;
    accepted: string;
    monthPlan?: string;
    acceptedInMonth?: string;
  }[];
  acceptedOn: BusinessDate;
  position: number;
  durationSeconds: number | null;
  entered: { amount: string } | null;
  parts: readonly (DateRange & {
    paymentTermId: string;
    fixedAmount: string | null;
    days?: number | null;
    wholeDays?: number | null;
  })[];
  base: BasisCommission['base'];
  baseAmount: string | null;
  event: BasisCommission['event'];
  eventOn: BusinessDate | null;
  contractAmount: CommissionSource['contractAmount'];
  isProlongation: boolean;
  amount: string;
  reason: string;
  source: AdjustmentSource['source'];
  corrects: AdjustmentSource['corrects'];
  candidates: readonly string[];
  divergence: LineDivergence;
}>;

/** Снимок строки → понятные входные значения. Сумма здесь не считается. */
export function lineBasis(
  kind: EnumCode<'accrualKind'>,
  details: BreakdownDetails,
): LineBasis {
  const d = details as Snapshot;
  return {
    formula: d.formula ?? '—',
    scheme: d.scheme ?? null,
    rate: d.rate ?? d.unitRate ?? d.fixedAmount ?? null,
    rateBasis: d.rateBasis ?? null,
    currency: d.currency ?? 'KZT',
    amountInCurrency: d.amountInCurrency ?? null,
    fxRate: d.fxRate ?? null,
    fxRateDate: d.fxRateDate ?? null,
    quantity: d.quantity ?? null,
    period: d.period ?? null,
    part: d.part ?? null,
    workingDays: d.workingDays ?? null,
    wholeDays: d.wholeDays ?? null,
    months: d.months ?? [],
    carryover: d.carryover ?? null,
    percent: percentOf(d),
    volumes: (d.volumes ?? []).map((volume) => ({
      itemName: volume.itemName,
      plan: volume.personalPlan,
      accepted: volume.accepted,
      monthPlan: volume.monthPlan ?? null,
      acceptedInMonth: volume.acceptedInMonth ?? null,
    })),
    acceptedOn: d.acceptedOn ?? null,
    unitNo: d.position ?? null,
    durationSeconds: d.durationSeconds ?? null,
    salaryParts: (d.parts ?? []).map(
      ({ paymentTermId, from, to, fixedAmount, days, wholeDays }) => ({
        paymentTermId,
        from,
        to,
        fixedAmount,
        workingDays: days ?? null,
        wholeDays: wholeDays ?? null,
      }),
    ),
    enteredAmount: d.entered?.amount ?? null,
    commission: kind === 'COMMISSION' ? commissionOf(d) : null,
    adjustment:
      kind === 'ADJUSTMENT' && d.amount !== undefined
        ? {
            amount: d.amount,
            reason: d.reason ?? '',
            sourceKey: d.source?.key ?? d.corrects?.key ?? null,
          }
        : null,
    candidateTermIds: d.candidates ?? [],
  };
}

/** Почему утверждённая сумма отличается от нового расчёта; null — совпадает. */
export const lineDivergence = (
  details: BreakdownDetails,
): LineDivergence | null => (details as Snapshot).divergence ?? null;

/** Приёмка сдельной строки: у строки подтверждённого месяца записи в реестре может не быть. */
export const acceptanceId = (details: BreakdownDetails): string | null =>
  typeof details.taskAcceptanceId === 'string'
    ? details.taskAcceptanceId
    : null;

function percentOf({
  percent,
  percentChoice,
  overLimitRule,
}: Snapshot): BasisPercent | null {
  // У комиссии под тем же именем лежит число, а не результат измерения
  if (!percent || typeof percent === 'string') return null;
  if (percent.readiness === 'NOT_APPLICABLE') return null;
  return {
    source: percent.source,
    measured: percent.measured,
    payable: percent.readiness === 'READY' ? percent.payable : null,
    overLimitRule: overLimitRule ?? null,
    choiceReason: percentChoice?.source ? percentChoice.reason : null,
  };
}

const commissionOf = (d: Snapshot): BasisCommission => ({
  base: d.base ?? null,
  baseAmount: d.baseAmount ?? null,
  percent: typeof d.percent === 'string' ? d.percent : null,
  event: d.event ?? null,
  eventOn: d.eventOn ?? null,
  contractAmount: d.contractAmount ?? null,
  isProlongation: d.isProlongation ?? false,
});
