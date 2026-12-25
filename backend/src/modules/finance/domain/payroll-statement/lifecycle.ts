import { DomainError } from '../../../../platform/errors/domain-error';
import type { EnumCode } from '../../../directory';
import type { StatementTotals } from './totals';
import type { StatementStatus } from './types';

export type StatementMove = 'SUBMIT' | 'RETURN' | 'APPROVE' | 'CLOSE';
export type StatementAction = 'FORM' | 'REFRESH' | StatementMove | 'EXPORT';
export const STATEMENT_ACTIONS = [
  'FORM',
  'REFRESH',
  'SUBMIT',
  'RETURN',
  'APPROVE',
  'CLOSE',
  'EXPORT',
] as const satisfies readonly StatementAction[];

const MOVES: Record<
  StatementMove,
  {
    readonly from: StatementStatus;
    readonly to: StatementStatus;
    readonly event: EnumCode<'payrollStatementAction'>;
  }
> = {
  SUBMIT: { from: 'DRAFT', to: 'ON_REVIEW', event: 'SUBMITTED' },
  RETURN: { from: 'ON_REVIEW', to: 'DRAFT', event: 'RETURNED' },
  APPROVE: { from: 'ON_REVIEW', to: 'APPROVED', event: 'APPROVED' },
  CLOSE: { from: 'APPROVED', to: 'CLOSED', event: 'CLOSED' },
};

/** Переход и запись истории; из другого статуса — ошибка без записи. */
export function statementMove(move: StatementMove, status: StatementStatus) {
  const rule = MOVES[move];
  if (rule.from !== status)
    throw new DomainError('PAYROLL_STATEMENT_TRANSITION', { move, status });
  return rule;
}

/** Утверждённую ведомость не меняют ни расчёт, ни новая версия. */
export const isLocked = (status: StatementStatus) =>
  status === 'APPROVED' || status === 'CLOSED';

/** Почему ведомость нельзя отправить или утвердить. Фильтры списка сюда не попадают. */
export const STATEMENT_BLOCKERS = [
  /** Расчёт месяца обновили или изменилось направление оклада: версия собрана из прежних данных. */
  'OUTDATED',
  'HAS_GAPS',
  'SALARY_DIRECTION_NOT_SET',
  /** Сумма строки не совпадает с реестром начислений. */
  'TOTALS_MISMATCH',
] as const;
export type StatementBlocker = (typeof STATEMENT_BLOCKERS)[number];

export interface StatementReadiness {
  readonly isCurrent: boolean;
  readonly totals: Pick<StatementTotals, 'issueCount'>;
  /** Сотрудников нескольких направлений, у которых не выбрано, где учесть оклад. */
  readonly undecidedCount: number;
  readonly mismatchCount: number;
}

export function statementBlockers({
  isCurrent,
  totals,
  undecidedCount,
  mismatchCount,
}: StatementReadiness): StatementBlocker[] {
  const found: [StatementBlocker, boolean][] = [
    ['OUTDATED', !isCurrent],
    ['HAS_GAPS', totals.issueCount > undecidedCount],
    ['SALARY_DIRECTION_NOT_SET', undecidedCount > 0],
    ['TOTALS_MISMATCH', mismatchCount > 0],
  ];
  return found.flatMap(([code, applies]) => (applies ? [code] : []));
}

/** Права пользователя на ведомость направления целиком. */
export type StatementRights = Readonly<
  Record<Exclude<StatementAction, 'REFRESH'>, boolean>
>;

/**
 * Действия для экрана. Сервер всё равно проверяет статус, права и версию при каждом запросе:
 * список подсказывает, какие кнопки показать.
 */
export function allowedActions(
  status: StatementStatus | null,
  can: StatementRights,
  blockers: readonly StatementBlocker[],
): StatementAction[] {
  if (status === null) return can.FORM ? ['FORM'] : [];
  const ready = blockers.length === 0;
  const moves: Record<StatementStatus, [StatementAction, boolean][]> = {
    DRAFT: [
      ['REFRESH', can.FORM],
      ['SUBMIT', can.SUBMIT && ready],
    ],
    ON_REVIEW: [
      ['RETURN', can.RETURN],
      ['APPROVE', can.APPROVE && ready],
    ],
    APPROVED: [['CLOSE', can.CLOSE]],
    CLOSED: [],
  };
  return [...moves[status], ['EXPORT', can.EXPORT] as const].flatMap(
    ([action, allowed]) => (allowed ? [action] : []),
  );
}
