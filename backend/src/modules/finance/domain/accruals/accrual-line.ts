import {
  MoneyDecimal,
  type MoneyValue,
} from '../../../../platform/money/money';
import type { BusinessDate } from '../../../../platform/time/business-date';

/** Версия правил расчёта строки; хранится в `accruals.formula_version`. */
export const ACCRUAL_FORMULA_VERSION = 'accruals-v2';

export type AccrualBlockerCode =
  | 'RATE_NOT_AGREED'
  | 'RATE_CONFLICT'
  | 'DURATION_MISSING'
  | 'TIER_MISSING'
  | 'UNIT_MISMATCH'
  | 'CALENDAR_NOT_CONFIRMED'
  | 'START_DATE_MISSING'
  | 'SALARY_PARTIAL_MONTH'
  | 'ASSIGNMENT_ENDS_IN_MONTH'
  | 'TERMS_CHANGED_IN_MONTH'
  | 'FX_RATE_MISSING'
  | 'PRODUCTION_RUN_REQUIRED';

export type CalculatedKind = 'SALARY' | 'PROJECT_RATE' | 'PER_UNIT';

/** Что расчёт сохраняет в `breakdown`: формула, входы и, для роликов, каждая штука. */
export interface BreakdownDetails {
  readonly formula: string;
  readonly paymentTermId: string | null;
  readonly [detail: string]: unknown;
}
export interface AccrualBreakdown extends BreakdownDetails {
  readonly blockers: readonly AccrualBlockerCode[];
}

/**
 * Строка, которую расчёт предлагает записать (ADR-29). Блокер не исключение: строка
 * NEEDS_REVIEW без суммы, её уточняет уполномоченный сотрудник.
 */
export interface AccrualLine {
  readonly kind: CalculatedKind;
  readonly status: 'DRAFT' | 'NEEDS_REVIEW';
  readonly idempotencyKey: string;
  readonly accrualMonth: BusinessDate;
  readonly currency: string;
  readonly amount: string | null;
  readonly blockerCode: AccrualBlockerCode | null;
  readonly quantity: string | null;
  readonly unitRate: string | null;
  readonly factor: string | null;
  readonly workingDays: number | null;
  readonly monthWorkingDays: number | null;
  readonly breakdown: AccrualBreakdown;
  readonly formulaVersion: string;
}

export type LineHead = Pick<
  AccrualLine,
  'kind' | 'idempotencyKey' | 'accrualMonth' | 'currency'
>;

export interface LineDetails {
  readonly quantity?: string | null;
  readonly unitRate?: string | null;
  readonly factor?: string | null;
  readonly workingDays?: number | null;
  readonly monthWorkingDays?: number | null;
  readonly breakdown: BreakdownDetails;
}

/** Сумма строки: точный расчёт, округление HALF_UP до копеек только в конце. */
export function lineAmount(value: MoneyValue) {
  return new MoneyDecimal(value).toFixed(2);
}

export function draftLine(
  head: LineHead,
  amount: MoneyValue,
  details: LineDetails,
): AccrualLine {
  return {
    ...head,
    status: 'DRAFT',
    amount: lineAmount(amount),
    blockerCode: null,
    quantity: details.quantity ?? null,
    unitRate: details.unitRate ?? null,
    factor: details.factor ?? null,
    workingDays: details.workingDays ?? null,
    monthWorkingDays: details.monthWorkingDays ?? null,
    breakdown: { ...details.breakdown, blockers: [] },
    formulaVersion: ACCRUAL_FORMULA_VERSION,
  };
}

/** Строка «Требует уточнения»: первый блокер — в колонке, все — в разбивке. */
export function reviewLine(
  head: LineHead,
  blockers: readonly [AccrualBlockerCode, ...AccrualBlockerCode[]],
  details: LineDetails,
): AccrualLine {
  return {
    ...draftLine(head, 0, details),
    status: 'NEEDS_REVIEW',
    amount: null,
    blockerCode: blockers[0],
    breakdown: { ...details.breakdown, blockers: [...new Set(blockers)] },
  };
}

/** Курс к тенге на бизнес-дату; null — курса в справочнике нет. */
export interface FxRate {
  readonly rate: string;
  readonly date: BusinessDate;
}

/** Строка с суммой в тенге: ровно то, что проверяет ck_accruals_amount_kzt. */
export interface LineInKzt {
  readonly line: AccrualLine;
  readonly amountKzt: string | null;
  readonly fxRate: string | null;
  readonly fxRateDate: BusinessDate | null;
}

/**
 * Пересчёт в тенге по курсу на дату основания. Валютная строка без курса не считается:
 * она требует уточнения (FX_RATE_MISSING), сумма в валюте сохраняется в разбивке.
 */
export function inKzt(line: AccrualLine, fx: FxRate | null): LineInKzt {
  if (line.currency === 'KZT')
    return { line, amountKzt: line.amount, fxRate: null, fxRateDate: null };
  if (!fx) {
    const blockers = line.breakdown.blockers;
    return {
      line: {
        ...line,
        status: 'NEEDS_REVIEW',
        amount: null,
        blockerCode: line.blockerCode ?? 'FX_RATE_MISSING',
        breakdown: {
          ...line.breakdown,
          amountInCurrency: line.amount,
          blockers: [...new Set([...blockers, 'FX_RATE_MISSING' as const])],
        },
      },
      amountKzt: null,
      fxRate: null,
      fxRateDate: null,
    };
  }
  return {
    line,
    amountKzt:
      line.amount === null
        ? null
        : lineAmount(new MoneyDecimal(line.amount).times(fx.rate)),
    fxRate: fx.rate,
    fxRateDate: fx.date,
  };
}

export function monthKey(month: BusinessDate) {
  return month.slice(0, 7);
}
