/** Деньги, даты и время для экрана. */

const TIME_ZONE = 'Asia/Almaty';

export function formatMoney(value: string | number, currency = 'KZT') {
  const amount = Number(value);
  // Тиыны видны, только если они есть
  const fractionDigits = Number.isInteger(amount) ? 0 : 2;
  return new Intl.NumberFormat('ru-KZ', {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);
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
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format();
}
