import { MoneyDecimal } from '../../../platform/money/money';

/**
 * Сравнение с нормативом загрузки (ТЗ задач §8, ADR-28 D5). Превышение — предупреждение,
 * а не запрет. Нет норматива — «Не задано», нечего сравнивать — «Не применимо».
 */
export type NormStatus =
  'OK' | 'OVER_NORM' | 'UNDER_NORM' | 'NOT_SET' | 'NOT_APPLICABLE';

export interface NormBounds {
  readonly value: string | null;
  readonly minValue: string | null;
  readonly maxValue: string | null;
}

export function normStatus(
  actual: string | null,
  norm: NormBounds | null,
): NormStatus {
  if (!norm) return 'NOT_SET';
  if (actual === null) return 'NOT_APPLICABLE';
  const max = norm.maxValue ?? norm.value;
  if (max !== null && new MoneyDecimal(actual).gt(max)) return 'OVER_NORM';
  if (norm.minValue !== null && new MoneyDecimal(actual).lt(norm.minValue))
    return 'UNDER_NORM';
  return 'OK';
}

const SEVERITY: readonly NormStatus[] = [
  'OVER_NORM',
  'UNDER_NORM',
  'OK',
  'NOT_APPLICABLE',
  'NOT_SET',
];
/** Самое важное для списка: превышение, затем недогрузка. */
export function worstStatus(statuses: readonly NormStatus[]): NormStatus {
  for (const status of SEVERITY) if (statuses.includes(status)) return status;
  return 'NOT_SET';
}

/** Процент исполнения по одной единице: только при плане больше нуля. */
export function completion(accepted: string, planned: string): string | null {
  const plan = new MoneyDecimal(planned);
  if (plan.lte(0)) return null;
  return new MoneyDecimal(accepted)
    .div(plan)
    .mul(100)
    .toDecimalPlaces(1)
    .toString();
}
