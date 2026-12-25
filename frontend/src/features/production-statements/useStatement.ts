import { useMutation, useQuery } from '@tanstack/react-query';
import { MAX_PAGE_SIZE } from '../../shared/api/page';
import { SENSITIVE } from '../../shared/api/sensitive';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useAttemptKey } from '../../shared/lib/requestKey';
import { useRefreshPayroll } from '../production-payroll/usePayrollMonth';
import {
  stateKey,
  statementMonthKey,
  statementsApi,
  type Statement,
} from './api';

/** Ведомость месяца. Правку мог сохранить другой человек, поэтому в покое — редкая проверка. */
export const useStatementMonth = (directionId: string, month: string) =>
  useQuery({
    ...SENSITIVE,
    queryKey: statementMonthKey(directionId, month),
    queryFn: ({ signal }) => statementsApi.month(directionId, month, signal),
    refetchInterval: 30_000,
  });

export const useStatementEvents = (statement: Statement) =>
  usePagedQuery(
    [...stateKey(statement), 'events'],
    (page, signal) => statementsApi.events(statement.id, page, signal),
    { sensitive: true },
  );

/** Версии нужны, только если их больше одной. */
export const useStatementVersions = (statement: Statement) =>
  useQuery({
    ...SENSITIVE,
    queryKey: [...stateKey(statement), 'versions', statement.revision],
    queryFn: ({ signal }) =>
      statementsApi.versions(
        statement.id,
        { page: 1, limit: MAX_PAGE_SIZE },
        signal,
      ),
    enabled: statement.revision > 1,
  });

export type StatementMove = Pick<Statement, 'id' | 'version'> &
  (
    | { kind: 'submit' | 'approve' | 'close' }
    | { kind: 'return'; comment: string }
  );

/**
 * Действия над ведомостью. Кнопки ждут ответа и свежего состояния, поэтому второе нажатие не
 * проходит; потерянный ответ повторяется с тем же ключом. После конфликта экран уже свежий.
 */
export function useStatementActions(directionId: string, month: string) {
  const refresh = useRefreshPayroll();
  const { keyOf, settle } = useAttemptKey();
  const onSettled = (_: unknown, error: unknown) => {
    settle(error);
    return refresh();
  };
  const form = useMutation({
    mutationFn: (source: {
      runId: string;
      expectedRevision: number | null;
    }) => {
      const body = { directionId, month, ...source };
      return statementsApi.form({ ...body, idempotencyKey: keyOf(body) });
    },
    onSettled,
  });
  const move = useMutation({
    mutationFn: ({ id, version, ...step }: StatementMove) => {
      const idempotencyKey = keyOf({ id, version, ...step });
      return step.kind === 'return'
        ? statementsApi.return(id, {
            version,
            comment: step.comment,
            idempotencyKey,
          })
        : statementsApi[step.kind](id, { version, idempotencyKey });
    },
    onSettled,
  });
  return {
    form,
    move,
    isPending: form.isPending || move.isPending,
    // Ошибку возврата показывает его окно
    error:
      form.error ?? (move.variables?.kind === 'return' ? null : move.error),
  };
}
export type StatementActions = ReturnType<typeof useStatementActions>;
