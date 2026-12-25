import type Decimal from 'decimal.js';
import {
  addMonths,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { MoneyDecimal } from '../../../../platform/money/money';
import { lastDayOfMonth } from '../accruals/work-calendar';
import type { PayrollCalendar } from '../payroll-rules';
import { countDays, overlap, sameRange } from './month-calendar';
import type { DateRange, MonthCalendar } from './types';

export type ShareProblem = 'CALENDAR_NOT_CONFIRMED' | 'NO_WORKING_DAYS';

/** Доля отрезка: рабочие дни части и целого. null в днях — часть и есть целое. */
export interface RateShare {
  readonly days: number | null;
  readonly wholeDays: number | null;
}

/**
 * Какую долю целого занимает часть. Целому отрезку календарь не нужен: полный месяц или
 * период целиком — всегда 1, даже пока календарь не подтверждён.
 */
export function shareOf(
  calendar: MonthCalendar,
  rule: PayrollCalendar,
  part: DateRange,
  whole: DateRange,
): RateShare | ShareProblem {
  if (sameRange(part, whole)) return { days: null, wholeDays: null };
  const wholeDays = countDays(calendar, rule, whole);
  if (typeof wholeDays === 'string') return wholeDays;
  if (wholeDays === 0) return 'NO_WORKING_DAYS';
  const days = countDays(calendar, rule, part);
  return typeof days === 'string' ? days : { days, wholeDays };
}

export const shareFactor = ({ days, wholeDays }: RateShare): Decimal =>
  days === null || wholeDays === null
    ? new MoneyDecimal(1)
    : new MoneyDecimal(days).div(wholeDays);

const round = (value: Decimal) => value.toDecimalPlaces(2);

/** Часть отрезка в одном месяце. */
export interface MonthShare extends DateRange {
  readonly month: BusinessDate;
  readonly workingDays: number;
  readonly amount: Decimal;
}

/**
 * Сумма за договорный период по месяцам отрезка. Копейки округления достаются последней части,
 * поэтому месяцы вместе дают ровно сумму отрезка (ТЗ 3.2 §6).
 */
export function monthShares(
  amount: Decimal,
  segment: DateRange,
  whole: DateRange,
  count: (range: DateRange) => number,
): MonthShare[] {
  const wholeDays = count(whole);
  const part = (days: number) => round(amount.times(days).div(wholeDays));
  const months = monthsOf(segment)
    .map((range) => ({
      ...range,
      month: firstDayOfMonth(range.from),
      workingDays: count(range),
    }))
    .filter(({ workingDays }) => workingDays > 0);
  let left = part(months.reduce((sum, own) => sum + own.workingDays, 0));
  return months.map((own, index) => {
    const share = index === months.length - 1 ? left : part(own.workingDays);
    left = left.minus(share);
    return { ...own, amount: share };
  });
}

function monthsOf(range: DateRange): DateRange[] {
  const result: DateRange[] = [];
  for (
    let month = firstDayOfMonth(range.from);
    month <= range.to;
    month = addMonths(month, 1)
  ) {
    const own = overlap(range, { from: month, to: lastDayOfMonth(month) });
    if (own) result.push(own);
  }
  return result;
}
