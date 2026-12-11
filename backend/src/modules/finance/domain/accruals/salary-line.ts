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
import { lastDayOfMonth } from './work-calendar';

/** Окладные условия сотрудника, действующие хотя бы один день месяца. */
export interface SalaryTerm {
  readonly id: string;
  readonly currency: string;
  readonly fixedAmount: string | null;
  readonly validFrom: BusinessDate;
  /** Последний день действия включительно; null — бессрочно. */
  readonly validTo: BusinessDate | null;
}
export interface SalaryInput {
  readonly employeeId: string;
  readonly month: BusinessDate;
  readonly terms: readonly SalaryTerm[];
  /** Дата приёма и последний рабочий день, если известны. */
  readonly hiredOn?: BusinessDate | null;
  readonly dismissedOn?: BusinessDate | null;
}

/**
 * Оклад за месяц (ТЗ финансов §5): полная сумма условий, не делится между проектами.
 * Правила неполного месяца найма, увольнения и смены оклада не утверждены (ТЗ §6) —
 * такая строка требует уточнения, а не считается пропорционально.
 */
export function salaryLine(input: SalaryInput): AccrualLine | null {
  const first = firstDayOfMonth(input.month);
  const last = lastDayOfMonth(first);
  const [term, ...others] = input.terms;
  if (!term) return null;
  const head = {
    kind: 'SALARY' as const,
    idempotencyKey: `salary:${input.employeeId}:${monthKey(first)}`,
    accrualMonth: first,
    currency: term.currency,
  };
  const details = {
    breakdown: {
      formula: 'fixedAmount',
      paymentTermId: term.id,
      fixedAmount: term.fixedAmount,
      terms: input.terms.map((t) => t.id),
    },
  };
  const blockers: AccrualBlockerCode[] = [];
  if (others.length > 0) blockers.push('TERMS_CHANGED_IN_MONTH');
  const partial =
    term.validFrom > first ||
    (term.validTo !== null && term.validTo < last) ||
    (input.hiredOn != null && input.hiredOn > first) ||
    (input.dismissedOn != null && input.dismissedOn < last);
  if (partial) blockers.push('SALARY_PARTIAL_MONTH');
  if (term.fixedAmount === null) blockers.push('RATE_NOT_AGREED');
  const [blocker, ...rest] = blockers;
  if (blocker) return reviewLine(head, [blocker, ...rest], details);
  return draftLine(head, financeDecimal(term.fixedAmount ?? ''), details);
}
