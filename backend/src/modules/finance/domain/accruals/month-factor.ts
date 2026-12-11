import { MoneyDecimal } from '../../../../platform/money/money';
import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import {
  lastDayOfMonth,
  monthWorkingDays,
  workingDaysBetween,
  type CalendarMonth,
} from './work-calendar';

export const FACTOR_SCALE = 10;

export type MonthFactor =
  | {
      readonly factor: string;
      /** null — полный месяц: календарь не нужен. */
      readonly workingDays: number | null;
      readonly monthWorkingDays: number | null;
      readonly startsOn: BusinessDate;
    }
  | { readonly blocker: 'CALENDAR_NOT_CONFIRMED' };

/**
 * Коэффициент неполного первого месяца (ТЗ финансов §6, ADR-29 D3): рабочие дни с даты
 * старта (включительно) до конца месяца / рабочие дни месяца. Старт до месяца — полный месяц.
 */
export function monthFactor(
  month: BusinessDate,
  startsOn: BusinessDate,
  calendar: CalendarMonth | null,
): MonthFactor {
  const first = firstDayOfMonth(month);
  if (startsOn <= first)
    return {
      factor: new MoneyDecimal(1).toFixed(FACTOR_SCALE),
      workingDays: null,
      monthWorkingDays: null,
      startsOn,
    };
  if (!calendar?.confirmed || firstDayOfMonth(calendar.month) !== first)
    return { blocker: 'CALENDAR_NOT_CONFIRMED' };
  const total = monthWorkingDays(calendar);
  if (total === 0) return { blocker: 'CALENDAR_NOT_CONFIRMED' };
  const worked = workingDaysBetween(calendar, startsOn, lastDayOfMonth(first));
  return {
    factor: new MoneyDecimal(worked).div(total).toFixed(FACTOR_SCALE),
    workingDays: worked,
    monthWorkingDays: total,
    startsOn,
  };
}

/**
 * Производный план первого месяца (ТЗ §6): договорный план не меняется, показывается
 * целая часть и исходное дробное значение.
 */
export function derivedMonthPlan(monthlyPlan: number, factor: string) {
  const raw = new MoneyDecimal(monthlyPlan).times(factor);
  return {
    raw: raw.toFixed(FACTOR_SCALE),
    value: raw.floor().toNumber(),
  };
}
