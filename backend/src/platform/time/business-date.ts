/**
 * Бизнес-даты (§11.6): календарная дата в часовом поясе агентства, строка YYYY-MM-DD.
 * «Сегодня», месяц начисления и «за 5 дней до конца периода» считаются здесь, а не в UTC
 * сервера: в 01:00 по Алматы в UTC ещё вчера (с 01.03.2024 весь Казахстан в UTC+5).
 * Чистый TypeScript на Intl — без зависимостей, можно использовать в domain/.
 */
export type BusinessDate = string;

export const DEFAULT_BUSINESS_TIMEZONE = 'Asia/Almaty';

const BUSINESS_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isBusinessDate(value: string): boolean {
  const match = BUSINESS_DATE.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number) as [
    number,
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function assertBusinessDate(value: string): void {
  if (!isBusinessDate(value)) {
    throw new RangeError(`Invalid business date: ${value}`);
  }
}

/** Календарная дата момента времени в заданном часовом поясе. */
export function toBusinessDate(
  instant: Date,
  timeZone: string = DEFAULT_BUSINESS_TIMEZONE,
): BusinessDate {
  // Локаль en-CA форматирует дату как YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

export function addDays(date: BusinessDate, days: number): BusinessDate {
  assertBusinessDate(date);
  const [year, month, day] = date.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}

/** Календарные месяцы; 31 января + 1 месяц = последний день февраля. */
export function addMonths(date: BusinessDate, months: number): BusinessDate {
  assertBusinessDate(date);
  const [year, month, day] = date.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const last = new Date(Date.UTC(year, month + months, 0));
  return new Date(
    Date.UTC(year, month - 1 + months, Math.min(day, last.getUTCDate())),
  )
    .toISOString()
    .slice(0, 10);
}

/** Первое число месяца — так хранится месяц начисления (accrual_month). */
export function firstDayOfMonth(date: BusinessDate): BusinessDate {
  assertBusinessDate(date);
  return `${date.slice(0, 7)}-01`;
}

/** Значение для колонки date: полночь UTC, без сдвига дня. */
export function businessDateToUtc(date: BusinessDate): Date {
  assertBusinessDate(date);
  return new Date(`${date}T00:00:00.000Z`);
}

/** Момент начала бизнес-дня: фильтр «с даты» по колонке timestamptz. */
export function businessDayStart(
  date: BusinessDate,
  timeZone: string = DEFAULT_BUSINESS_TIMEZONE,
): Date {
  const midnight = businessDateToUtc(date);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(midnight)
      .map(({ type, value }) => [type, Number(value)]),
  ) as Record<string, number>;
  const local = Date.UTC(
    parts.year ?? 0,
    (parts.month ?? 1) - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  // Смещение пояса на этот день: полночь там наступает раньше UTC на столько же
  return new Date(midnight.getTime() - (local - midnight.getTime()));
}

/** Обратно из колонки date. */
export function utcToBusinessDate(date: Date): BusinessDate {
  return date.toISOString().slice(0, 10);
}

/** Разность календарных дат, без влияния часового пояса сервера. */
export function daysBetween(start: BusinessDate, end: BusinessDate): number {
  return (
    (businessDateToUtc(end).getTime() - businessDateToUtc(start).getTime()) /
    86400000
  );
}
