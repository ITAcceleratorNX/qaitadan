import type { EnumCode } from '../../../directory';
import {
  addDays,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { maxDate, minDate, payCalendar } from '../adwave-payroll/pay-calendar';
import { MoneyDecimal } from '../../../../platform/money/money';
import { financeDecimal } from '../economics-formula';
import {
  draftLine,
  monthKey,
  reviewLine,
  type AccrualBlockerCode,
  type AccrualLine,
} from './accrual-line';
import { FACTOR_SCALE } from './month-factor';
import { rateSlices, type RatePeriod } from './rate-slices';
import { lastDayOfMonth } from './work-calendar';

/** Условия, закреплённые в назначении: только то, что нужно ставке за проект. */
export interface ProjectRateTerm {
  readonly id: string;
  readonly scheme: EnumCode<'paymentScheme'>;
  readonly currency: string;
  readonly fixedAmount: string | null;
  readonly perProjectAmount: string | null;
  readonly rateBasis: EnumCode<'paymentRateBasis'> | null;
  readonly payPercentSource: EnumCode<'payPercentSource'> | null;
}
export interface ProjectRateInput {
  readonly month: BusinessDate;
  readonly assignment: {
    readonly id: string;
    readonly validFrom: BusinessDate;
    /** Первый день без назначения (интервал `[)`); null — бессрочно. */
    readonly validTo: BusinessDate | null;
  };
  /** Договорные периоды проекта, пересекающие месяц. */
  readonly periods: readonly RatePeriod[];
  /** null — в назначении нет условий: ставка «Не согласована». */
  readonly term: ProjectRateTerm | null;
  /** В этом месяце у назначения больше одного отрезка условий (ADR-35 п. 4). */
  readonly termsChanged?: boolean;
}

/** Ставка за проект: у PER_PROJECT и FIXED_PLUS_PER_PROJECT — доплата, у MANUAL — сумма. */
function ratePerSlice(term: ProjectRateTerm): string | null | undefined {
  switch (term.scheme) {
    case 'PER_PROJECT':
    case 'FIXED_PLUS_PER_PROJECT':
      return term.perProjectAmount;
    case 'MANUAL':
      return term.fixedAmount;
    default:
      return undefined;
  }
}

/**
 * Этот расчёт умеет только ставку за договорный период без процента. Остальные правила
 * считает запуск Production (3.2): без остановки вышла бы полная ставка вместо доли.
 */
const calculable = (term: ProjectRateTerm) =>
  term.rateBasis === 'CONTRACT_PERIOD' &&
  term.payPercentSource === 'NOT_APPLIED';

/** Таблица учёта Qaitadan считает пн–пт и праздники не вычитает. */
const CALENDAR = payCalendar('WEEKDAYS');

/**
 * Ставка за проект в месяце (ADR-29 п. 7, таблица учёта Qaitadan): ставка делится по
 * рабочим дням отрезка договора между календарными месяцами. Проект 20.11–19.12 даёт 7 из
 * 21 дня в ноябре и 14 из 21 в декабре, вместе — ровно ставку. При уходе и замене внутри
 * отрезка каждый получает за свои рабочие дни, последний день участия оплачивается. Число задач и процент
 * выполнения на сумму не влияют. null — ставки в этом месяце нет.
 */
export function projectRateLine(input: ProjectRateInput): AccrualLine | null {
  const first = firstDayOfMonth(input.month);
  const last = lastDayOfMonth(first);
  const { assignment, term } = input;
  const rate = term ? ratePerSlice(term) : null;
  if (rate === undefined) return null;
  const lastDay = assignment.validTo ? addDays(assignment.validTo, -1) : null;
  const slices = input.periods.flatMap(rateSlices).flatMap((slice) => {
    const from = maxDate(maxDate(slice.from, assignment.validFrom), first);
    const to = minDate(minDate(slice.to, lastDay ?? slice.to), last);
    if (from > to) return [];
    return [
      {
        ...slice,
        workingDays: CALENDAR.count(from, to),
        sliceWorkingDays: CALENDAR.count(slice.from, slice.to),
      },
    ];
  });
  const worked = slices.filter((slice) => slice.workingDays > 0);
  if (worked.length === 0) return null;

  const blockers: AccrualBlockerCode[] = [];
  if (rate === null) blockers.push('RATE_NOT_AGREED');
  // Месяц по отрезкам считает запуск Production (3.2)
  if (input.termsChanged) blockers.push('TERMS_CHANGED_IN_MONTH');
  if (term && !calculable(term)) blockers.push('PRODUCTION_RUN_REQUIRED');
  // Сколько платить за остаток длинного договора короче месяца, не утверждено
  if (slices.some((slice) => slice.partial))
    blockers.push('ASSIGNMENT_ENDS_IN_MONTH');

  const only = worked.length === 1 ? worked[0] : undefined;
  const whole = only?.workingDays === only?.sliceWorkingDays;
  const details = {
    unitRate: rate,
    // У двух отрезков нет одной доли: дни каждого — в разбивке
    factor: only
      ? new MoneyDecimal(only.workingDays)
          .div(only.sliceWorkingDays)
          .toFixed(FACTOR_SCALE)
      : null,
    workingDays: only && !whole ? only.workingDays : null,
    monthWorkingDays: only && !whole ? only.sliceWorkingDays : null,
    breakdown: {
      formula: 'Σ rate × workingDays / sliceWorkingDays',
      paymentTermId: term?.id ?? null,
      scheme: term?.scheme ?? null,
      startsOn: assignment.validFrom,
      assignmentEndsBefore: assignment.validTo,
      slices: worked.map(({ from, to, workingDays, sliceWorkingDays }) => ({
        from,
        to,
        workingDays,
        sliceWorkingDays,
      })),
    },
  };
  const head = {
    kind: 'PROJECT_RATE' as const,
    idempotencyKey: `project:${assignment.id}:${monthKey(first)}`,
    accrualMonth: first,
    currency: term?.currency ?? 'KZT',
  };
  const [blocker, ...rest] = blockers;
  if (blocker) return reviewLine(head, [blocker, ...rest], details);
  return draftLine(
    head,
    worked.reduce(
      (sum, slice) =>
        sum.plus(
          financeDecimal(rate ?? '')
            .times(slice.workingDays)
            .div(slice.sliceWorkingDays),
        ),
      new MoneyDecimal(0),
    ),
    details,
  );
}
