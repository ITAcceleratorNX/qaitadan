import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { financeDecimal } from '../economics-formula';
import {
  draftLine,
  monthKey,
  reviewLine,
  type AccrualBlockerCode,
  type AccrualLine,
} from './accrual-line';
import { monthFactor } from './month-factor';
import { lastDayOfMonth, type CalendarMonth } from './work-calendar';

/** Условия, закреплённые в назначении: только то, что нужно ставке за проект. */
export interface ProjectRateTerm {
  readonly id: string;
  readonly scheme:
    'FIXED' | 'PER_PROJECT' | 'FIXED_PLUS_PER_PROJECT' | 'PER_UNIT' | 'MANUAL';
  readonly currency: string;
  readonly fixedAmount: string | null;
  readonly perProjectAmount: string | null;
}
export interface ProjectRateInput {
  readonly month: BusinessDate;
  readonly assignment: {
    readonly id: string;
    readonly validFrom: BusinessDate | null;
    /** Первый день без назначения (интервал `[)`); null — бессрочно. */
    readonly validTo: BusinessDate | null;
    /** Назначение заменило другое: замена в середине месяца не утверждена (ТЗ §6). */
    readonly replacement?: boolean;
  };
  /** Договорный период проекта: старт и последний день включительно. */
  readonly period: {
    readonly startsOn: BusinessDate | null;
    readonly endsOn: BusinessDate | null;
  };
  /** null — в назначении нет условий: ставка «Не согласована». */
  readonly term: ProjectRateTerm | null;
  readonly calendar: CalendarMonth | null;
}

/** Ставка за проект: у PER_PROJECT и FIXED_PLUS_PER_PROJECT — доплата, у MANUAL — сумма. */
function monthlyRate(term: ProjectRateTerm): string | null | undefined {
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

/** Последний день назначения и периода внутри месяца; null — работает весь остаток месяца. */
function endsInMonth(input: ProjectRateInput, last: BusinessDate) {
  const assignmentEnd = input.assignment.validTo;
  const periodEnd = input.period.endsOn;
  return (
    (assignmentEnd !== null && assignmentEnd <= last) ||
    (periodEnd !== null && periodEnd < last)
  );
}

/**
 * Месячная ставка назначения (ТЗ финансов §5–§6, ADR-29 D3): не умножается на число задач
 * и не уменьшается на процент выполнения. Первый неполный месяц — коэффициент рабочих
 * дней; последний неполный месяц не утверждён и требует уточнения.
 * null — назначение не даёт проектной ставки в этом месяце.
 */
export function projectRateLine(input: ProjectRateInput): AccrualLine | null {
  const first = firstDayOfMonth(input.month);
  const last = lastDayOfMonth(first);
  const { assignment, period, term } = input;
  const rate = term ? monthlyRate(term) : null;
  if (rate === undefined) return null;
  const startsOn =
    assignment.validFrom === null || period.startsOn === null
      ? null
      : assignment.validFrom > period.startsOn
        ? assignment.validFrom
        : period.startsOn;
  if (startsOn !== null && startsOn > last) return null;
  if (assignment.validTo !== null && assignment.validTo <= first) return null;
  const head = {
    kind: 'PROJECT_RATE' as const,
    idempotencyKey: `project:${assignment.id}:${monthKey(first)}`,
    accrualMonth: first,
    currency: term?.currency ?? 'KZT',
  };
  const blockers: AccrualBlockerCode[] = [];
  if (rate === null) blockers.push('RATE_NOT_AGREED');
  if (startsOn === null) blockers.push('START_DATE_MISSING');
  const replacedInMonth =
    assignment.replacement === true && startsOn !== null && startsOn > first;
  if (endsInMonth(input, last) || replacedInMonth)
    blockers.push('ASSIGNMENT_ENDS_IN_MONTH');
  const factor =
    startsOn === null ? null : monthFactor(first, startsOn, input.calendar);
  if (factor && 'blocker' in factor) blockers.push(factor.blocker);
  const calculated = factor && !('blocker' in factor) ? factor : null;
  const details = {
    unitRate: rate ?? null,
    factor: calculated?.factor ?? null,
    workingDays: calculated?.workingDays ?? null,
    monthWorkingDays: calculated?.monthWorkingDays ?? null,
    breakdown: {
      formula: 'monthlyRate × factor',
      paymentTermId: term?.id ?? null,
      scheme: term?.scheme ?? null,
      startsOn,
      assignmentEndsBefore: assignment.validTo,
      periodEndsOn: period.endsOn,
    },
  };
  const [blocker, ...rest] = blockers;
  if (blocker || !calculated || !rate)
    return reviewLine(head, [blocker ?? 'RATE_NOT_AGREED', ...rest], details);
  return draftLine(
    head,
    financeDecimal(rate).times(calculated.factor),
    details,
  );
}
