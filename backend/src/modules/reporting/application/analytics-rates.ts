import { MoneyDecimal } from '../../../platform/money/money';

/**
 * Процент part / base × 100 с одним знаком (ТЗ §5). null — база нулевая или неизвестна:
 * экран показывает «—», а не 0 %.
 */
export function percent(
  part: string | number | null,
  base: string | number | null,
): string | null {
  if (part === null || base === null) return null;
  const denominator = new MoneyDecimal(base);
  if (denominator.isZero()) return null;
  return new MoneyDecimal(part)
    .div(denominator)
    .mul(100)
    .toDecimalPlaces(1)
    .toFixed(1);
}

/** Доля продлений: продлённые / все с зафиксированным итогом. Ожидающие не в знаменателе. */
export function prolongationRate(extended: number, notExtended: number) {
  return percent(extended, extended + notExtended);
}

/** Остаток по одной позиции и единице; null — нет плана. Перевыполнение — 0, не минус. */
export function remaining(planned: string | null, accepted: string) {
  if (planned === null) return null;
  const rest = new MoneyDecimal(planned).sub(accepted);
  return (rest.isNegative() ? new MoneyDecimal(0) : rest).toString();
}
