import {
  addDays,
  addMonths,
  type BusinessDate,
} from '../../../../platform/time/business-date';

/** Договорный период; даты включительно. */
export interface RatePeriod {
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
}

/** Отрезок договорного периода, за который полагается одна ставка за проект. */
export interface RateSlice {
  readonly from: BusinessDate;
  readonly to: BusinessDate;
  /** Остаток длинного периода короче месяца: сколько за него платить, не утверждено. */
  readonly partial: boolean;
}

/** Период в 30 или 90 дней расходится с календарными месяцами на 1–3 дня. */
const DRIFT_DAYS = 3;

/**
 * Месячные отрезки договорного периода от даты старта: 20.11–19.12, 20.12–19.01… Ставка
 * за проект — за один отрезок, поэтому квартальный договор даёт три ставки, а обычный
 * период в 30 дней — одну. Первый отрезок оплачивается полной ставкой при любой длине.
 */
export function rateSlices({ startsOn, endsOn }: RatePeriod): RateSlice[] {
  const slices: RateSlice[] = [];
  for (let from = startsOn, index = 1; from <= endsOn; index += 1) {
    const full = addDays(addMonths(startsOn, index), -1);
    const to = endsOn <= addDays(full, DRIFT_DAYS) ? endsOn : full;
    slices.push({
      from,
      to,
      partial: slices.length > 0 && to < addDays(full, -DRIFT_DAYS),
    });
    from = addDays(to, 1);
  }
  return slices;
}
