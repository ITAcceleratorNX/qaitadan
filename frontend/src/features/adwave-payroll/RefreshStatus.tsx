import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDateTime } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { payrollApi, payrollKey } from './api';
import { Freshness } from './Freshness';
import { CHANGE_SOURCE } from './labels';

/**
 * Состояние месяца (ТЗ 2.5 §6): версия, время обновления, затронутые сотрудники, причина и
 * «Повторить» после сбоя. Когда фоновое обновление закончилось, экран перечитывается.
 */
export function RefreshStatus({ month }: { month: string }) {
  const cache = useQueryClient();
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...payrollKey(month), 'refresh'],
    queryFn: ({ signal }) => payrollApi.refresh(month, signal),
    // Правку мог сохранить другой пользователь: в покое — редкая проверка
    refetchInterval: (q) =>
      q.state.data?.state === 'UPDATING' ? 2_000 : 30_000,
  });
  const s = query.data;
  const shown = useRef<string>(undefined);
  const version = s && `${s.month}/${s.state}/${s.runId ?? ''}`;
  useEffect(() => {
    if (!version) return;
    const changed =
      shown.current !== undefined &&
      shown.current !== version &&
      shown.current.startsWith(month);
    shown.current = version;
    if (changed) void cache.invalidateQueries({ queryKey: payrollKey(month) });
  }, [version, month, cache]);
  const retry = useMutation({
    mutationFn: () => payrollApi.retryRefresh(month),
    onSettled: () => cache.invalidateQueries({ queryKey: payrollKey(month) }),
  });
  if (!s || s.state === 'NOT_CALCULATED') return null;
  const last = s.changes[0];
  return (
    <section className="payroll-summary" aria-label="Состояние расчёта">
      <div className="payroll-summary-head">
        <Freshness state={s.state} />
        <span className="muted-line">
          {[
            formatMonth(s.month),
            s.statementRevision &&
              `версия ведомости ${String(s.statementRevision)}`,
            s.lastSuccessAt && `обновлено ${formatDateTime(s.lastSuccessAt)}`,
            s.affectedEmployees !== null &&
              `затронуто сотрудников: ${String(s.affectedEmployees)}`,
            s.problemRows !== null &&
              `проблемных строк: ${String(s.problemRows)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {s.state === 'FAILED' && s.canRetry && (
          <Button
            size="sm"
            loading={retry.isPending}
            onClick={() => {
              retry.mutate();
            }}
          >
            Повторить
          </Button>
        )}
      </div>
      {s.state === 'FAILED' && (
        <p className="hint is-warning">
          Показан последний успешный результат, он уже не актуален
          {s.errorCode && ` (код ${s.errorCode})`}. Повтор произойдёт
          автоматически.
        </p>
      )}
      {last && (
        <p className="muted-line">
          Последнее изменение:{' '}
          {[
            CHANGE_SOURCE[last.sourceType] ?? last.sourceType,
            last.projectName,
            last.actorName,
            formatDateTime(last.createdAt),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <ErrorBanner error={retry.error} />
    </section>
  );
}
