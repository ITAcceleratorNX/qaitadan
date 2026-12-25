import { MoneyDecimal } from '../../../../platform/money/money';
import type { BusinessDate } from '../../../../platform/time/business-date';
import type { PercentCarryover } from '../payroll-rules';
import { dependsOnPercent } from './build';
import type { StatementLine, StatementStatus } from './types';

export const CARRYOVER_STATES = [
  /** Записан при закрытии этого или более раннего месяца. */
  'RECORDED',
  /** Целевой месяц ещё считается: часть найдёт его расчёт. */
  'NEW',
  /** Целевая ведомость утверждена и эту часть уже учла верно. */
  'COUNTED',
  /** Целевая ведомость утверждена с другой суммой: нужна поправка. */
  'MISMATCH',
] as const;
export type CarryoverState = (typeof CARRYOVER_STATES)[number];

export type FutureLine = Pick<
  StatementLine,
  | 'key'
  | 'kind'
  | 'employeeId'
  | 'projectId'
  | 'projectPeriodId'
  | 'assignmentId'
  | 'workMonth'
  | 'details'
> & { readonly amount: string };

/** Что об этой части известно в целевом месяце. */
export interface CarryoverTarget {
  readonly statementId: string;
  readonly status: StatementStatus;
  /** Сумма части в действующей версии; null — такой части в ней нет. */
  readonly amount: string | null;
  /** Начисление этой части; null — в реестр она не попала. */
  readonly accrualId: string | null;
  /** Оформленные поправки к этой части. */
  readonly corrected: string;
}
export interface RecordedCarryover {
  /** Ведомость, закрытие которой передало часть. */
  readonly statementId: string;
  readonly amount: string;
  readonly isAmountFixed: boolean;
}

export interface CarryoverPlan extends Omit<
  FutureLine,
  'workMonth' | 'details'
> {
  readonly targetMonth: BusinessDate;
  readonly state: CarryoverState;
  /** false — сумма зависит от процента, её посчитает целевой месяц. */
  readonly isAmountFixed: boolean;
  readonly target: CarryoverTarget | null;
  /** Ведомость, которая уже передала часть; null — ещё не передана. */
  readonly recordedBy: string | null;
  /** Сколько не хватает в утверждённом целевом месяце; у остальных — ноль. */
  readonly difference: string;
}

/**
 * Что будет с остатком при закрытии месяца (ТЗ 3.3 §4). Перенос — ссылка на ту же часть ставки,
 * поэтому сам он ничего не начисляет и повторное закрытие суммы не добавляет.
 */
export function carryoverPlan(
  line: FutureLine,
  rule: PercentCarryover,
  recorded: RecordedCarryover | undefined,
  target: CarryoverTarget | undefined,
): CarryoverPlan {
  const isAmountFixed =
    recorded?.isAmountFixed ??
    !(dependsOnPercent(line) && rule === 'RECALCULATE');
  const plan = {
    key: line.key,
    kind: line.kind,
    employeeId: line.employeeId,
    projectId: line.projectId,
    projectPeriodId: line.projectPeriodId,
    assignmentId: line.assignmentId,
    targetMonth: line.workMonth,
    amount: recorded?.amount ?? line.amount,
    isAmountFixed,
    target: target ?? null,
    recordedBy: recorded?.statementId ?? null,
    difference: '0.00',
  };
  if (recorded) return { ...plan, state: 'RECORDED' };
  if (target?.status !== 'APPROVED' && target?.status !== 'CLOSED')
    return { ...plan, state: 'NEW' };
  // Сумму с процентом определяет целевой месяц: раз часть в нём есть, она и верна
  if (!isAmountFixed && target.amount !== null)
    return { ...plan, state: 'COUNTED' };
  const difference = new MoneyDecimal(line.amount)
    .minus(target.amount ?? 0)
    .minus(target.corrected);
  return {
    ...plan,
    state: difference.isZero() ? 'COUNTED' : 'MISMATCH',
    difference: difference.toFixed(2),
  };
}
