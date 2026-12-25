import { MoneyDecimal } from '../../../../platform/money/money';
import { lineAmount, monthKey } from './accrual-line';

/** Утверждённая строка, к которой пишется корректировка, и её прежние корректировки. */
export interface AdjustedSource {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly accrualMonth: string;
  readonly amount: string | null;
  readonly currency: string;
  readonly fxRate: string | null;
  /** Сумма неотменённых корректировок в валюте строки. */
  readonly adjusted: string;
  /** Сколько корректировок уже было: номер в ключе идемпотентности. */
  readonly adjustments: number;
}

export type AdjustmentProblem =
  'ACCRUAL_NOT_APPROVED' | 'ACCRUAL_ADJUSTMENT_INVALID';

export interface AdjustmentAmounts {
  readonly idempotencyKey: string;
  readonly amount: string;
  readonly amountKzt: string;
  /** Итог основания после корректировки: исходная сумма + все корректировки. */
  readonly total: string;
}

/**
 * Корректировка (ADR-29 D6): подписанная дельта к утверждённой строке. Исходная строка и
 * закрытый месяц не меняются; итог основания не может стать отрицательным. `draftsOf` —
 * расчётный месяц Production: в нём поправка относится и к черновику этого месяца, сумма
 * которого ещё пересчитается, поэтому итог не проверяется (ADR-36 п. 8).
 */
export function adjustment(
  source: AdjustedSource,
  delta: string,
  { draftsOf }: { readonly draftsOf?: string } = {},
): AdjustmentAmounts | AdjustmentProblem {
  // Корректируется только исходная строка: у корректировки корректировки не бывает
  if (source.kind === 'ADJUSTMENT') return 'ACCRUAL_ADJUSTMENT_INVALID';
  const isDraft = source.status === 'DRAFT' && source.accrualMonth === draftsOf;
  if (!(source.status === 'APPROVED' || isDraft) || source.amount === null)
    return 'ACCRUAL_NOT_APPROVED';
  const change = new MoneyDecimal(delta);
  if (change.isZero()) return 'ACCRUAL_ADJUSTMENT_INVALID';
  const total = new MoneyDecimal(source.amount)
    .plus(source.adjusted)
    .plus(change);
  if (total.isNegative() && !isDraft) return 'ACCRUAL_ADJUSTMENT_INVALID';
  return {
    idempotencyKey: `adjust:${source.id}:${source.adjustments + 1}`,
    amount: lineAmount(change),
    amountKzt: lineAmount(
      source.fxRate === null ? change : change.times(source.fxRate),
    ),
    total: lineAmount(total),
  };
}

/** Месяц корректировки — текущий по бизнес-дате (ADR-29 D6). */
export function adjustmentMonth(today: string) {
  return `${monthKey(today)}-01`;
}
