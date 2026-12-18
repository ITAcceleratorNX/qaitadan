import Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import type { ComponentLine, IssueCode, RateTerms, ZeroReason } from './types';

export type Value =
  | { readonly kind: 'set'; readonly value: Decimal }
  | { readonly kind: 'na' }
  | { readonly kind: 'missing' };

/** Значение компонента ставки. Отсутствие или «Требует уточнения» — не ноль. */
export function rateValue(
  terms: RateTerms,
  code: string,
  unit: 'amount' | 'percent' = 'amount',
): Value {
  const row = terms.components[code];
  if (!row || row.state === 'NEEDS_CLARIFICATION') return { kind: 'missing' };
  if (row.state === 'NOT_APPLICABLE') return { kind: 'na' };
  const raw = row[unit];
  if (raw == null) return { kind: 'missing' };
  return { kind: 'set', value: new MoneyDecimal(raw) };
}

export const ONE = new MoneyDecimal(1);
export const HUNDRED = new MoneyDecimal(100);

export function zeroLine(
  code: string,
  condition: string,
  zeroReason: ZeroReason,
  base: string | null = null,
  details?: ComponentLine['details'],
): ComponentLine {
  return {
    code,
    condition,
    base,
    coefficient: '0',
    amount: '0',
    zeroReason,
    ...(details ? { details } : {}),
  };
}

export function issueLine(
  code: string,
  condition: string,
  issue: IssueCode,
  details?: ComponentLine['details'],
): ComponentLine {
  return {
    code,
    condition,
    base: null,
    coefficient: '1',
    amount: null,
    issue,
    ...(details ? { details } : {}),
  };
}

/** Строка компонента из значения ставки: задано — сумма × коэффициент, иначе ноль или пропуск. */
export function valueLine(
  code: string,
  condition: string,
  value: Value,
  coefficient: Decimal = ONE,
  details?: ComponentLine['details'],
): ComponentLine {
  if (value.kind === 'missing')
    return issueLine(code, condition, 'RATE_MISSING', details);
  if (value.kind === 'na')
    return zeroLine(code, condition, 'NOT_APPLICABLE', null, details);
  return {
    code,
    condition,
    base: value.value.toString(),
    coefficient: coefficient.toString(),
    amount: value.value.times(coefficient).toString(),
    ...(details ? { details } : {}),
  };
}
