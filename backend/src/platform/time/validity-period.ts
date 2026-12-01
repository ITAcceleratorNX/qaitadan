import { type BusinessDate, addDays } from './business-date';

/** Период действия, оба дня входят; validTo null — бессрочно. */
export interface ValidityPeriod {
  readonly validFrom: BusinessDate;
  readonly validTo: BusinessDate | null;
}

export interface PeriodStart<T extends ValidityPeriod> {
  /** Кто действовал на эту дату: его нужно закончить накануне (endsOn). */
  readonly interrupted: {
    readonly period: T;
    readonly endsOn: BusinessDate;
  } | null;
  /** До какого дня действует новое значение; null — бессрочно. */
  readonly validTo: BusinessDate | null;
}

/**
 * Новое значение (условия оплаты, норматив) действует с даты validFrom до начала следующего,
 * а прежнее заканчивается накануне. Так история остаётся, и пропусков в ней не появляется.
 *
 * Если значение с такой датой начала уже есть, прерывать нечего: запись отклонит
 * ограничение БД ex_*_no_overlap. Оно же защищает от одновременных запросов.
 * Даты YYYY-MM-DD можно сравнивать как строки.
 */
export function startPeriod<T extends ValidityPeriod>(
  periods: readonly T[],
  validFrom: BusinessDate,
): PeriodStart<T> {
  const dayBefore = addDays(validFrom, -1);
  const current = periods.find(
    (period) =>
      period.validFrom < validFrom &&
      (period.validTo === null || period.validTo >= validFrom),
  );
  const nextStart = periods
    .map((period) => period.validFrom)
    .filter((start) => start > validFrom)
    .sort()[0];

  return {
    interrupted: current ? { period: current, endsOn: dayBefore } : null,
    validTo: nextStart ? addDays(nextStart, -1) : null,
  };
}
