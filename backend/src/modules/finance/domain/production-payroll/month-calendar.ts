import {
  addMonths,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { payCalendar } from '../adwave-payroll/pay-calendar';
import type { PayrollCalendar } from '../payroll-rules';
import type { DateRange } from './types';

/** Производственный календарь: исключения и подтверждённые месяцы. */
export interface MonthCalendar {
  readonly exceptions: readonly {
    readonly day: BusinessDate;
    readonly isWorking: boolean;
  }[];
  readonly confirmedMonths: ReadonlySet<BusinessDate>;
}

export type DayCount = number | 'CALENDAR_NOT_CONFIRMED';

/**
 * Рабочие дни отрезка по правилу направления. Производственный календарь участвует в расчёте,
 * только когда подтверждены все месяцы отрезка: иначе доля изменится задним числом.
 */
export function countDays(
  calendar: MonthCalendar,
  rule: PayrollCalendar,
  { from, to }: DateRange,
): DayCount {
  if (rule === 'WEEKDAYS') return payCalendar('WEEKDAYS').count(from, to);
  for (
    let month = firstDayOfMonth(from);
    month <= to;
    month = addMonths(month, 1)
  )
    if (!calendar.confirmedMonths.has(month)) return 'CALENDAR_NOT_CONFIRMED';
  return payCalendar('PRODUCTION', calendar.exceptions).count(from, to);
}

/** Пересечение отрезков; null — общих дней нет. */
export function overlap(a: DateRange, b: DateRange): DateRange | null {
  const from = a.from > b.from ? a.from : b.from;
  const to = a.to < b.to ? a.to : b.to;
  return from <= to ? { from, to } : null;
}

export const sameRange = (a: DateRange, b: DateRange) =>
  a.from === b.from && a.to === b.to;
