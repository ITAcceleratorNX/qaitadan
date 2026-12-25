import type { EnumCode } from '../../directory';
import { MoneyDecimal } from '../../../platform/money/money';
import type { ManualPercentNextPeriod } from './payroll-rules';

export type PayPercentSource = EnumCode<'payPercentSource'>;

/** Правила ставки из условий оплаты; null — не выбрано. */
export interface PercentRule {
  readonly payPercentSource: PayPercentSource | null;
  readonly overLimitRule: EnumCode<'overLimitRule'> | null;
}

/** Решение по назначению за договорный период: важнее правила из условий. */
export interface PercentChoice {
  readonly id: string;
  readonly versionNo: number;
  /** null — снова действует правило из условий. */
  readonly source: PayPercentSource | null;
  /** В процентных пунктах, только у ручного ввода. */
  readonly percent: string | null;
  readonly reason: string;
}

/** Позиция объёма назначения в периоде. */
export interface PercentVolume {
  readonly workUnitId: string | null;
  readonly contractPlan: string | null;
  readonly personalPlan: string | null;
  readonly accepted: string;
}

export type PercentGap =
  | 'PAY_PERCENT_SOURCE_NOT_SET'
  | 'PAY_PERCENT_NOT_SET'
  | 'PLAN_IS_ZERO'
  | 'PERCENT_UNITS_DIFFER'
  | 'OVER_LIMIT_RULE_NOT_SET';

/** Проценты — в процентных пунктах: «60» — это 60 %. */
export type PayPercent =
  | { readonly readiness: 'NOT_APPLICABLE' }
  | {
      readonly readiness: 'READY';
      readonly source: PayPercentSource;
      /** Измеренное значение без обрезки. */
      readonly measured: string;
      /** На сколько умножается ставка. */
      readonly payable: string;
    }
  | {
      readonly readiness: 'NEEDS_CLARIFICATION';
      readonly reason: PercentGap;
      readonly source: PayPercentSource | null;
      readonly measured: string | null;
    };

const FULL = 100;
const DIGITS = 4;

/**
 * Процент, на который умножается ставка (ТЗ Production 3.1 §4). Доля работ и выполнение
 * плана берутся, только если так выбрано; пустое значение нулём не становится.
 */
export function payPercent(
  rule: PercentRule,
  choice: PercentChoice | null,
  volumes: readonly PercentVolume[],
): PayPercent {
  const source = choice?.source ?? rule.payPercentSource;
  const gap = (reason: PercentGap, measured: string | null = null) =>
    ({
      readiness: 'NEEDS_CLARIFICATION',
      reason,
      source,
      measured,
    }) as const;
  if (source === null) return gap('PAY_PERCENT_SOURCE_NOT_SET');
  if (source === 'NOT_APPLIED') return { readiness: 'NOT_APPLICABLE' };
  const value = measure(source, choice, volumes);
  if (typeof value === 'string') return gap(value);
  const measured = value.toDecimalPlaces(DIGITS).toString();
  if (value.lte(FULL))
    return { readiness: 'READY', source, measured, payable: measured };
  if (rule.overLimitRule === null)
    return gap('OVER_LIMIT_RULE_NOT_SET', measured);
  return {
    readiness: 'READY',
    source,
    measured,
    payable: rule.overLimitRule === 'CAP_AT_100' ? String(FULL) : measured,
  };
}

function measure(
  source: Exclude<PayPercentSource, 'NOT_APPLIED'>,
  choice: PercentChoice | null,
  volumes: readonly PercentVolume[],
): InstanceType<typeof MoneyDecimal> | PercentGap {
  if (source === 'MANUAL')
    return choice?.percent == null
      ? 'PAY_PERCENT_NOT_SET'
      : new MoneyDecimal(choice.percent);
  // Ролики и выезды не складываются: процент по разным единицам выбирает человек
  if (new Set(volumes.map(({ workUnitId }) => workUnitId)).size > 1)
    return 'PERCENT_UNITS_DIFFER';
  const total = (pick: (volume: PercentVolume) => string | null) =>
    volumes.reduce(
      (sum, volume) => sum.add(pick(volume) ?? 0),
      new MoneyDecimal(0),
    );
  const personal = total(({ personalPlan }) => personalPlan);
  const [part, whole] =
    source === 'PLAN_COMPLETION'
      ? [total(({ accepted }) => accepted), personal]
      : [personal, total(({ contractPlan }) => contractPlan)];
  if (personal.lte(0) || whole.lte(0)) return 'PLAN_IS_ZERO';
  return part.div(whole).mul(FULL);
}

/** Доля одной позиции для показа; null — «Не применимо»: нет плана, а не ноль. */
export function volumePercent(
  part: string | null,
  whole: string | null,
): string | null {
  if (part === null || whole === null || new MoneyDecimal(whole).lte(0))
    return null;
  return new MoneyDecimal(part)
    .div(whole)
    .mul(FULL)
    .toDecimalPlaces(DIGITS)
    .toString();
}

/**
 * Решение, которое действует в периоде. Ручной процент прошлого периода переносится, только
 * если так настроено в правилах зарплаты; иначе его вводят заново.
 */
export function effectiveChoice(
  current: PercentChoice | null,
  previous: PercentChoice | null,
  nextPeriod: ManualPercentNextPeriod,
): PercentChoice | null {
  if (current) return current;
  if (previous?.source !== 'MANUAL') return previous;
  return nextPeriod === 'CARRY_OVER'
    ? previous
    : { ...previous, percent: null };
}
