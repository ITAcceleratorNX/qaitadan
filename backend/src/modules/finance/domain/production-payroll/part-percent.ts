import type Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import { measurePercent, type MeasuredPercent } from '../pay-percent';
import type { PayrollTerm } from '../payroll-components';
import { overlap, sameRange } from './month-calendar';
import type { MonthScope } from './payroll-line';
import { shareFactor, shareOf, type ShareProblem } from './rate-share';
import type { DateRange, ParticipationInput, PlannedVolume } from './types';

/** План и факт позиции; у ставки за месяц — ещё и доля плана, которая приходится на месяц. */
interface MeasuredVolume extends PlannedVolume {
  readonly monthPlan?: string;
  readonly acceptedInMonth?: string;
}
export interface PartPercent extends MeasuredPercent {
  readonly volumes: readonly MeasuredVolume[];
  /** Долю плана не посчитать: нужен календарь. */
  readonly problem: ShareProblem | null;
}

/**
 * Процент для части ставки. План в 3.1 задан на договорный период. Ставке за месяц нужен план
 * месяца: иначе в первый неполный месяц время уменьшило бы сумму дважды — долей дней и планом,
 * который ещё не могли выполнить (ТЗ 3.2 §4). Исходный план остаётся рядом.
 */
export function partPercent(
  part: ParticipationInput,
  term: PayrollTerm,
  { month, last, calendar }: MonthScope,
): PartPercent {
  const choice = part.percentChoice;
  const range = monthOfPlan(part, term, { from: month, to: last });
  if (!range)
    return {
      ...measurePercent(term, choice, part.scope),
      volumes: part.scope,
      problem: null,
    };
  const share = shareOf(
    calendar,
    part.periodRules.periodRateCalendar,
    range.inMonth,
    range.whole,
  );
  if (typeof share === 'string')
    return {
      percent: { readiness: 'NOT_APPLICABLE' },
      factor: new MoneyDecimal(1),
      volumes: part.scope,
      problem: share,
    };
  const measured = part.scope.map((volume) => ({
    ...volume,
    personalPlan: new MoneyDecimal(volume.personalPlan ?? 0)
      .times(shareFactor(share))
      .toString(),
    accepted: acceptedBetween(part, volume, month, last).toString(),
  }));
  return {
    ...measurePercent(term, choice, measured),
    volumes: part.scope.map((volume, index) => ({
      ...volume,
      monthPlan: measured[index]?.personalPlan,
      acceptedInMonth: measured[index]?.accepted,
    })),
    problem: null,
  };
}

/** Дни участия в месяце и во всём периоде; null — план периода берётся целиком. */
function monthOfPlan(
  { segments, percentChoice }: ParticipationInput,
  term: PayrollTerm,
  month: DateRange,
) {
  const source = percentChoice?.source ?? term.payPercentSource;
  const first = segments[0];
  const last = segments.at(-1);
  if (term.rateBasis !== 'MONTH' || source !== 'PLAN_COMPLETION') return null;
  if (!first || !last) return null;
  const whole = { from: first.from, to: last.to };
  const inMonth = overlap(whole, month);
  return inMonth && !sameRange(whole, inMonth) ? { inMonth, whole } : null;
}

const acceptedBetween = (
  { accepted }: ParticipationInput,
  { scopeItemId }: PlannedVolume,
  from: string,
  to: string,
): Decimal =>
  accepted
    .filter(
      (work) =>
        work.scopeItemId === scopeItemId &&
        work.acceptedOn >= from &&
        work.acceptedOn <= to,
    )
    .reduce((sum, work) => sum.plus(work.volume), new MoneyDecimal(0));
