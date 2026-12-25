import type Decimal from 'decimal.js';
import {
  addMonths,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { MoneyDecimal } from '../../../../platform/money/money';
import { lastDayOfMonth } from '../accruals/work-calendar';
import type { PayrollCalendar } from '../payroll-rules';
import {
  countDays,
  type MonthCalendar,
  overlap,
  sameRange,
} from './month-calendar';
import type { DateRange } from './types';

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

/**
 * Часть суммы за договорный период, которая приходится на месяц. Копейки округления достаются
 * последней части отрезка, поэтому месяцы вместе дают ровно сумму отрезка (ТЗ 3.2 §6).
 */
export function monthPart(
  amount: Decimal,
  segment: DateRange,
  whole: DateRange,
  month: BusinessDate,
  count: (range: DateRange) => number,
): Decimal {
  const wholeDays = count(whole);
  const part = (days: number) => round(amount.times(days).div(wholeDays));
  const months = monthsOf(segment)
    .map((range) => ({ range, days: count(range) }))
    .filter(({ days }) => days > 0);
  const total = months.reduce((sum, { days }) => sum + days, 0);
  const last = months.at(-1);
  const own = months.find(({ range }) => firstDayOfMonth(range.from) === month);
  if (!own) return new MoneyDecimal(0);
  if (own !== last) return part(own.days);
  return months
    .slice(0, -1)
    .reduce((rest, { days }) => rest.minus(part(days)), part(total));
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
