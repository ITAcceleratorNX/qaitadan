import {
  addDays,
  addMonths,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';

/**
 * Производственный календарь месяца (ADR-29, D3): пн–пт рабочие, исключения — праздник
 * в будний день или рабочий выходной. Совпадает с функцией БД `work_calendar_working_days()`.
 */
export interface CalendarMonth {
  readonly month: BusinessDate;
  /** В расчёте используется только подтверждённый месяц. */
  readonly confirmed: boolean;
  readonly exceptions: readonly {
    readonly day: BusinessDate;
    readonly isWorking: boolean;
  }[];
}

export function lastDayOfMonth(month: BusinessDate): BusinessDate {
  return addDays(addMonths(firstDayOfMonth(month), 1), -1);
}

export function isWeekday(day: BusinessDate) {
  const weekday = new Date(`${day}T00:00:00.000Z`).getUTCDay();
  return weekday !== 0 && weekday !== 6;
}

/** Рабочие дни календаря с `from` по `to` включительно; обе даты — в месяце календаря. */
export function workingDaysBetween(
  calendar: CalendarMonth,
  from: BusinessDate,
  to: BusinessDate,
): number {
  const exceptions = new Map(
    calendar.exceptions.map((exception) => [
      exception.day,
      exception.isWorking,
    ]),
  );
  let count = 0;
  for (let day = from; day <= to; day = addDays(day, 1))
    if (exceptions.get(day) ?? isWeekday(day)) count += 1;
  return count;
}

export function monthWorkingDays(calendar: CalendarMonth): number {
  const month = firstDayOfMonth(calendar.month);
  return workingDaysBetween(calendar, month, lastDayOfMonth(month));
}
