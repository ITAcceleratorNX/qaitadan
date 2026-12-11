import { api, unwrap } from '../../shared/api/client';
import type { CalendarYearResponse } from '../../shared/api/schema';

export type CalendarYear = CalendarYearResponse;

/** Производственный календарь (ADR-29 D3): исключения и подтверждение месяцев. */
export const calendarApi = {
  key: ['finance', 'calendar'] as const,
  year: (year: number, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/calendar/{year}', {
        params: { path: { year } },
        signal,
      }),
    ),
  setDay: (date: string, isWorking: boolean, name: string | null) =>
    unwrap(
      api.PUT('/api/v1/finance/calendar/days/{date}', {
        params: { path: { date } },
        body: { isWorking, name },
      }),
    ),
  confirm: (month: string) =>
    unwrap(
      api.POST('/api/v1/finance/calendar/months/{month}/confirm', {
        params: { path: { month } },
      }),
    ),
  unconfirm: (month: string, reason: string) =>
    unwrap(
      api.POST('/api/v1/finance/calendar/months/{month}/unconfirm', {
        params: { path: { month } },
        body: { reason },
      }),
    ),
};
