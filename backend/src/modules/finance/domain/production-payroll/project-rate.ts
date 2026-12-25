import type Decimal from 'decimal.js';
import { monthKey, type LineHead } from '../accruals/accrual-line';
import { FACTOR_SCALE } from '../accruals/month-factor';
import { financeDecimal } from '../economics-formula';
import {
  projectRateAmount,
  when,
  type PayrollTerm,
} from '../payroll-components';
import type { RateMonth } from './line-basis';
import { countDays, overlap } from './month-calendar';
import { partPercent } from './part-percent';
import {
  informationLine,
  settledLine,
  type MonthScope,
  type Refs,
} from './payroll-line';
import {
  monthShares,
  shareFactor,
  shareOf,
  type RateShare,
  type ShareProblem,
} from './rate-share';
import type {
  DateRange,
  ParticipationInput,
  PayrollLine,
  SegmentInput,
} from './types';

const FORMULA = 'rate × workingDays / wholeDays × percent / 100';

/** Отрезок условий в расчётном месяце: что считаем и куда относится строка. */
interface RatePart {
  readonly part: ParticipationInput;
  readonly segment: SegmentInput;
  /** Дни отрезка внутри месяца. */
  readonly own: DateRange;
  readonly scope: MonthScope;
  readonly refs: Refs;
  readonly head: LineHead;
  readonly dates: Record<'period' | 'segment' | 'part', DateRange>;
}

/**
 * Ставка за проект на одном отрезке условий в расчётном месяце (ТЗ 3.2 §3–§4). null — в этом
 * месяце у отрезка нет рабочих дней или оплата только сдельная.
 */
export function projectRateLine(
  part: ParticipationInput,
  segment: SegmentInput,
  scope: MonthScope,
  conflict: boolean,
): PayrollLine | null {
  const own = overlap(segment, { from: scope.month, to: scope.last });
  if (!own) return null;
  const rate = ratePart(part, segment, own, scope);
  const { term } = segment;
  if (!term)
    return settledLine(
      rate.refs,
      rate.head,
      [segment.missing ?? 'RATE_NOT_AGREED'],
      () => 0,
      {
        breakdown: {
          formula: FORMULA,
          paymentTermId: null,
          ...rate.dates,
          candidates: segment.candidates,
          volumes: part.scope,
        },
      },
    );
  const amount = projectRateAmount(term);
  if (amount !== undefined) return agreedRate(rate, term, amount, conflict);
  if (term.scheme === 'PER_UNIT') return null;
  return informationLine(rate.refs, {
    key: rate.head.idempotencyKey,
    kind: 'PROJECT_RATE',
    state: 'NOT_APPLICABLE',
    details: { formula: '—', paymentTermId: term.id, ...rate.dates },
  });
}

function ratePart(
  part: ParticipationInput,
  segment: SegmentInput,
  own: DateRange,
  scope: MonthScope,
): RatePart {
  const { assignmentId, period } = part;
  return {
    part,
    segment,
    own,
    scope,
    refs: {
      employeeId: part.employeeId,
      projectId: part.projectId,
      projectPeriodId: period.id,
      assignmentId,
      paymentTermId: segment.term?.id ?? null,
      segmentFrom: segment.validFrom,
    },
    head: {
      kind: 'PROJECT_RATE',
      idempotencyKey: `project:${assignmentId}:${period.id}:${segment.validFrom}:${monthKey(scope.month)}`,
      accrualMonth: scope.month,
      currency: segment.term?.currency ?? 'KZT',
    },
    dates: {
      period: { from: period.from, to: period.to },
      segment: { from: segment.from, to: segment.to },
      part: own,
    },
  };
}

function agreedRate(
  { refs, head, dates, ...input }: RatePart,
  term: PayrollTerm,
  rate: string | null,
  conflict: boolean,
): PayrollLine | null {
  const share = rateShare(input, term);
  const known = typeof share === 'string' ? null : share;
  if (known?.days === 0) return null;
  const { percent, factor, volumes, problem } = partPercent(
    input.part,
    term,
    input.scope,
  );
  const gaps = [
    ...when(conflict, 'RATE_CONFLICT'),
    ...when(rate === null, 'RATE_NOT_AGREED'),
    ...when(term.rateBasis === null, 'RATE_BASIS_NOT_SET'),
    ...(percent.readiness === 'NEEDS_CLARIFICATION' ? [percent.reason] : []),
    ...(problem ? [problem] : []),
    ...(typeof share === 'string' ? [share] : []),
  ];
  const base = financeDecimal(rate ?? '0').times(factor);
  const months =
    term.rateBasis === 'CONTRACT_PERIOD' && known && !gaps.length
      ? periodMonths(base, known, input)
      : [];
  return settledLine(
    refs,
    head,
    gaps,
    () =>
      term.rateBasis === 'CONTRACT_PERIOD'
        ? (months.find(({ month }) => month === input.scope.month)?.amount ?? 0)
        : base.times(shareFactor(known ?? WHOLE)),
    {
      unitRate: rate,
      factor: known && shareFactor(known).toFixed(FACTOR_SCALE),
      workingDays: known?.days,
      monthWorkingDays: known?.wholeDays,
      breakdown: {
        formula: FORMULA,
        paymentTermId: term.id,
        scheme: term.scheme,
        rateBasis: term.rateBasis,
        rate,
        ...dates,
        // По отрезкам экономика 3.4 относит ставку к договорному периоду
        slices: known ? slices(input.own, known) : [],
        // Из частей других месяцев ведомость 3.3 берёт остаток
        months,
        percent,
        percentChoice: input.part.percentChoice,
        overLimitRule: term.overLimitRule,
        volumes,
      },
    },
  );
}

const WHOLE: RateShare = { days: null, wholeDays: null };
const slices = (own: DateRange, { days, wholeDays }: RateShare) =>
  days === null
    ? []
    : [{ ...own, workingDays: days, sliceWorkingDays: wholeDays }];

type ShareInput = Pick<RatePart, 'part' | 'segment' | 'own' | 'scope'>;

/** Ставка за месяц делится на дни месяца, сумма за период — на дни всего периода. */
function rateShare(
  { part, own, scope }: ShareInput,
  { rateBasis }: PayrollTerm,
): RateShare | ShareProblem {
  switch (rateBasis) {
    case 'MONTH':
      return shareOf(scope.calendar, part.monthRules.monthlyRateCalendar, own, {
        from: scope.month,
        to: scope.last,
      });
    case 'CONTRACT_PERIOD':
      return shareOf(
        scope.calendar,
        part.periodRules.periodRateCalendar,
        own,
        part.period,
      );
    case null:
      // Делить нечего: строку остановит RATE_BASIS_NOT_SET
      return WHOLE;
  }
}

/** Сумма за договорный период по месяцам: своя часть, прошедшие и будущие (ADR-37 п. 2). */
function periodMonths(
  base: Decimal,
  share: RateShare,
  { part, segment, own, scope }: ShareInput,
): RateMonth[] {
  // Период целиком внутри месяца: делить нечего, календарь не нужен
  if (share.days === null)
    return [
      { month: scope.month, ...own, workingDays: null, amount: money(base) },
    ];
  const rule = part.periodRules.periodRateCalendar;
  return monthShares(base, segment, part.period, (range) => {
    // Доля уже посчитана, значит, все месяцы периода подтверждены
    const days = countDays(scope.calendar, rule, range);
    return typeof days === 'number' ? days : 0;
  }).map(({ amount, ...month }) => ({ ...month, amount: money(amount) }));
}

const money = (value: Decimal) => value.toDecimalPlaces(2).toFixed(2);
