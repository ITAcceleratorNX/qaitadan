import type { PayrollLine } from './types';

/** Закреплённая сумма и та, что дал бы новый расчёт. */
export interface BasisCarryover {
  readonly amount: string;
  readonly calculatedAmount: string;
}

/**
 * Часть ставки, сумму которой закрепило закрытие прошлого месяца (ADR-37 п. 6). Сдвиг дат её уже
 * не меняет, новая сумма остаётся в пояснении. Пропуск данных закреплённая сумма не закрывает.
 */
export function carriedLine(
  line: PayrollLine,
  fixed: string | undefined,
): PayrollLine {
  const { entry, amount } = line;
  if (!fixed || !entry || amount === null || amount === fixed) return line;
  const carryover: BasisCarryover = { amount: fixed, calculatedAmount: amount };
  return {
    ...line,
    amount: fixed,
    details: { ...line.details, carryover },
    entry: {
      ...entry,
      amountKzt: fixed,
      line: {
        ...entry.line,
        amount: fixed,
        breakdown: { ...entry.line.breakdown, carryover },
      },
    },
  };
}
