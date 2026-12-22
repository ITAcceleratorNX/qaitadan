import { MoneyDecimal } from '../../../../platform/money/money';

/** Знаков после запятой у доли месяца (`accruals.factor`). */
export const FACTOR_SCALE = 10;

/**
 * Производный план первого месяца (ТЗ §6): договорный план не меняется, показывается
 * целая часть и исходное дробное значение.
 */
export function derivedMonthPlan(monthlyPlan: number, factor: string) {
  const raw = new MoneyDecimal(monthlyPlan).times(factor);
  return {
    raw: raw.toFixed(FACTOR_SCALE),
    value: raw.floor().toNumber(),
  };
}
