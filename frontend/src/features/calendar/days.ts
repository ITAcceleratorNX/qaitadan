import type { CalendarEvent } from './api';

/**
 * Дни и время календаря в поясе агентства. Казахстан живёт по UTC+5 круглый год,
 * поэтому время из поля ввода переводится с этим смещением (ADR-19).
 */
const TIME_ZONE = 'Asia/Almaty';
export const AGENCY_OFFSET = '+05:00';

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat('ru-KZ', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

/** День агентства, в который попадает момент: YYYY-MM-DD */
export const dayOf = (instant: string) => dayFormat.format(new Date(instant));
/** 14:00 */
export const timeOf = (instant: string) => timeFormat.format(new Date(instant));

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

export function addDays(day: string, days: number) {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + days);
  return iso(date);
}

/** Понедельник недели дня */
export function weekStart(day: string) {
  const weekday = (utc(day).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

export function monthStart(day: string) {
  return `${day.slice(0, 7)}-01`;
}

export function addMonths(day: string, months: number) {
  const date = utc(monthStart(day));
  date.setUTCMonth(date.getUTCMonth() + months);
  return iso(date);
}

export type Scale = 'week' | 'month';

/** Первый и последний день периода, включительно */
export function periodOf(anchor: string, scale: Scale) {
  if (scale === 'week') {
    const first = weekStart(anchor);
    return { first, last: addDays(first, 6) };
  }
  const first = monthStart(anchor);
  return { first, last: addDays(addMonths(first, 1), -1) };
}

/** Границы запроса: от полуночи первого дня до полуночи после последнего */
export function rangeOf({ first, last }: { first: string; last: string }) {
  return {
    from: `${first}T00:00:00${AGENCY_OFFSET}`,
    to: `${addDays(last, 1)}T00:00:00${AGENCY_OFFSET}`,
  };
}

/** Первый и последний день события в поясе агентства */
export function eventDays(event: CalendarEvent) {
  if (event.allDay && event.startsOn)
    return { first: event.startsOn, last: event.endsOn ?? event.startsOn };
  const first = dayOf(event.startsAt);
  // Окончание ровно в полночь относится к предыдущему дню
  const last = event.endsAt
    ? dayOf(new Date(new Date(event.endsAt).getTime() - 1).toISOString())
    : first;
  return { first, last: last < first ? first : last };
}

/** События по дням периода; многодневное событие попадает в каждый свой день. */
export function groupByDay(
  events: readonly CalendarEvent[],
  period: { first: string; last: string },
) {
  const days = new Map<string, CalendarEvent[]>();
  const sorted = [...events].sort((a, b) =>
    a.startsAt.localeCompare(b.startsAt),
  );
  for (const event of sorted) {
    const { first, last } = eventDays(event);
    for (
      let day = first < period.first ? period.first : first;
      day <= last && day <= period.last;
      day = addDays(day, 1)
    )
      days.set(day, [...(days.get(day) ?? []), event]);
  }
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b));
}

/** «10.12.2026, 14:00–16:00» или «10.12.2026 — 11.12.2026, весь день» */
export function whenText(event: CalendarEvent) {
  const { first, last } = eventDays(event);
  const date = (day: string) => day.split('-').reverse().join('.');
  if (event.allDay)
    return first === last
      ? `${date(first)}, весь день`
      : `${date(first)} — ${date(last)}, весь день`;
  const end = event.endsAt ? `–${timeOf(event.endsAt)}` : '';
  return `${date(first)}, ${timeOf(event.startsAt)}${end}`;
}

/** Время для поля datetime-local: YYYY-MM-DDTHH:mm в поясе агентства */
export function toLocalInput(instant: string) {
  return `${dayOf(instant)}T${timeOf(instant)}`;
}

/** Из поля datetime-local в момент со смещением агентства */
export function fromLocalInput(value: string) {
  return `${value}:00${AGENCY_OFFSET}`;
}
