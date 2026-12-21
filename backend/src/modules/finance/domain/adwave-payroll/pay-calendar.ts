import {
  addDays,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { isWeekday } from '../accruals/work-calendar';
import type { PayRules } from './types';

/** Календарь расчёта: сверка — пн–пт без праздников, рабочий режим — с исключениями. */
export interface PayCalendar {
  readonly mode: PayRules['calendar'];
  isWorking(day: BusinessDate): boolean;
  /** Рабочие дни с `from` по `to` включительно; пустой отрезок — 0. */
  count(from: BusinessDate, to: BusinessDate): number;
}

export function payCalendar(
  mode: PayRules['calendar'],
  exceptions: readonly { day: BusinessDate; isWorking: boolean }[] = [],
): PayCalendar {
  const overrides = new Map(
    mode === 'PRODUCTION' ? exceptions.map((e) => [e.day, e.isWorking]) : [],
  );
  const isWorking = (day: BusinessDate) => overrides.get(day) ?? isWeekday(day);
  return {
    mode,
    isWorking,
    count(from, to) {
      let days = 0;
      for (let day = from; day <= to; day = addDays(day, 1))
        if (isWorking(day)) days += 1;
      return days;
    },
  };
}

export const minDate = (a: BusinessDate, b: BusinessDate) => (a < b ? a : b);
export const maxDate = (a: BusinessDate, b: BusinessDate) => (a > b ? a : b);
