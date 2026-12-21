import { compare, hasFraction, isDecimal, round } from './decimal';

/** Деньги, даты и время для экрана. */

const TIME_ZONE = 'Asia/Almaty';

/**
 * Сумма строкой → «150 000 ₸». Intl форматирует строку как точное десятичное число,
 * без перевода в float.
 */
export function formatMoney(value: string, currency = 'KZT') {
  if (!isDecimal(value)) return value;
  const digits = hasFraction(value) ? 2 : 0;
  return new Intl.NumberFormat('ru-KZ', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(round(value, digits) as Intl.StringNumericLiteral);
}

/** Объём или количество без лишних нулей: «12.500» → «12,5». */
export function formatQuantity(value: string) {
  if (!isDecimal(value)) return value;
  return new Intl.NumberFormat('ru-KZ', { maximumFractionDigits: 6 }).format(
    value as Intl.StringNumericLiteral,
  );
}

/** 2026-12-01 → 01.12.2026 */
export function formatDate(date: string) {
  return date.slice(0, 10).split('-').reverse().join('.');
}

export function formatDateTime(instant: string) {
  return new Date(instant).toLocaleString('ru-KZ', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: TIME_ZONE,
  });
}

/** Сегодняшняя дата агентства, YYYY-MM-DD. */
export function today() {
  // Дата передаётся явно: format() без аргумента берёт системные часы в обход vi.setSystemTime.
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(
    new Date(),
  );
}

/** Разница со знаком: «+22 500 ₸» или «−22 500 ₸». */
export function signedMoney(value: string, currency = 'KZT') {
  const sign = compare(value, '0');
  const text = formatMoney(value.replace(/^-/, ''), currency);
  return sign > 0 ? `+${text}` : sign < 0 ? `−${text}` : text;
}
