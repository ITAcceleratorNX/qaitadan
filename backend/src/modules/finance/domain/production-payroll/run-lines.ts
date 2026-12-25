import { type EntryPlan, isRecalculable } from './entry-plan';
import type { PayrollLine } from './types';

/** Почему утверждённая сумма отличается от нового расчёта. */
export const DIVERGENCE_REASONS = [
  /** Новый расчёт даёт другую сумму или ждёт уточнения. */
  'AMOUNT_CHANGED',
  /** Основания больше нет: назначение снято, условия или дата события изменились. */
  'NO_BASIS',
  /** Основание появилось, когда месяц уже подтвердили. */
  'MONTH_LOCKED',
] as const;
export type DivergenceReason = (typeof DIVERGENCE_REASONS)[number];

/** Строка версии расчёта: снимок того, что показывают получателю и передают в 3.3. */
export interface RunLine extends Pick<
  PayrollLine,
  | 'key'
  | 'kind'
  | 'state'
  | 'employeeId'
  | 'projectId'
  | 'projectPeriodId'
  | 'assignmentId'
  | 'paymentTermId'
  | 'accrualId'
  | 'amount'
  | 'gaps'
  | 'details'
> {
  readonly isProtected: boolean;
  readonly diverges: boolean;
  /** Новая сумма, если она расходится с утверждённой; null — посчитать нельзя. */
  readonly calculatedAmount: string | null;
}

export interface RunContext {
  /** Месяц подтверждён или закрыт: расчёт только сверяет его с источниками. */
  readonly locked: boolean;
  /** Утверждённые поправки: их сумма уже не меняется. */
  readonly approved: ReadonlySet<string>;
}

/**
 * Строки версии (ADR-36 п. 11). Утверждённая сумма остаётся действующей, а рядом стоит новая:
 * исправляет её человек поправкой, а не расчёт.
 */
export function runLines(
  lines: readonly PayrollLine[],
  plans: readonly EntryPlan[],
  { locked, approved }: RunContext,
): RunLine[] {
  const byKey = new Map(plans.map((plan) => [plan.key, plan]));
  const calculated = new Set(lines.map(({ key }) => key));
  return [
    ...lines.map((line) => {
      const plan = byKey.get(line.key);
      if (plan?.stored?.status === 'APPROVED') return approvedLine(line, plan);
      // Черновик в закрытом месяце — оклад, который утвердит ведомость другого направления
      const isOpen = plan?.stored && isRecalculable(plan.stored);
      if (locked && !isOpen && line.entry && line.amount !== null)
        return lateLine(line);
      return ownLine(line, approved.has(line.accrualId ?? ''));
    }),
    ...plans.flatMap(({ key, outcome, stored }) =>
      !calculated.has(key) && stored && outcome === 'DIVERGES'
        ? [baselessLine(stored)]
        : [],
    ),
  ].sort((a, b) => (a.key < b.key ? -1 : 1));
}

function ownLine(line: PayrollLine, isProtected: boolean): RunLine {
  const { key, kind, state, amount, gaps, details, accrualId } = line;
  return {
    ...refs(line),
    key,
    kind,
    state,
    amount,
    gaps,
    details,
    accrualId,
    isProtected,
    diverges: false,
    calculatedAmount: null,
  };
}

const kept = {
  state: 'CALCULATED',
  gaps: [],
  isProtected: true,
} as const;

function approvedLine(line: PayrollLine, plan: EntryPlan): RunLine {
  const diverges = plan.outcome === 'DIVERGES';
  return {
    ...ownLine(line, true),
    ...kept,
    amount: plan.stored?.amountKzt ?? null,
    accrualId: plan.stored?.id ?? null,
    diverges,
    calculatedAmount: diverges ? line.amount : null,
    // Комиссию утвердили, а событие перенесли: строка снова ждёт его, основания для суммы нет
    details: diverges
      ? explained(line, line.entry ? 'AMOUNT_CHANGED' : 'NO_BASIS')
      : line.details,
  };
}

function lateLine(line: PayrollLine): RunLine {
  return {
    ...ownLine(line, true),
    ...kept,
    amount: '0.00',
    diverges: true,
    calculatedAmount: line.amount,
    details: explained(line, 'MONTH_LOCKED'),
  };
}

function baselessLine(stored: NonNullable<EntryPlan['stored']>): RunLine {
  return {
    ...refs(stored),
    ...kept,
    key: stored.idempotencyKey,
    kind: stored.kind,
    amount: stored.amountKzt,
    accrualId: stored.id,
    diverges: true,
    calculatedAmount: null,
    details: {
      formula: '—',
      paymentTermId: stored.paymentTermId,
      divergence: { reason: 'NO_BASIS', gaps: [] },
    },
  };
}

const explained = (line: PayrollLine, reason: DivergenceReason) => ({
  ...line.details,
  divergence: { reason, gaps: line.gaps },
});

const refs = ({
  employeeId,
  projectId,
  projectPeriodId,
  assignmentId,
  paymentTermId,
}: Pick<
  RunLine,
  | 'employeeId'
  | 'projectId'
  | 'projectPeriodId'
  | 'assignmentId'
  | 'paymentTermId'
>) => ({
  employeeId,
  projectId,
  projectPeriodId,
  assignmentId,
  paymentTermId,
});

/** Счётчики версии: сколько людей в расчёте и сколько строк ещё не вошло в сумму. */
export function runCounts(lines: readonly RunLine[]) {
  const count = (state: RunLine['state']) =>
    lines.filter((line) => line.state === state).length;
  return {
    recipientCount: new Set(lines.map(({ employeeId }) => employeeId)).size,
    issueCount: count('NEEDS_CLARIFICATION'),
    awaitingCount: count('AWAITING_EVENT'),
  };
}
