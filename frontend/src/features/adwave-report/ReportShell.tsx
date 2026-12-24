import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { isAccessDenied } from '../../shared/api/errors';
import { saveBlob } from '../../shared/lib/download';
import { formatDateTime } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { StatusBadge, type Tone } from '../../shared/ui/Feedback';
import { FilterBar } from '../../shared/ui/FilterBar';
import {
  ErrorBanner,
  Loading,
  ProtectedError,
} from '../../shared/ui/QueryState';
import { isReportChanged } from './api';

const STATE: Record<string, { label: string; tone: Tone }> = {
  CURRENT: { label: 'Актуально', tone: 'success' },
  UPDATING: { label: 'Обновляется', tone: 'info' },
  OUTDATED: { label: 'Данные устарели', tone: 'warning' },
  NO_DATA: { label: 'Расчётов ещё нет', tone: 'neutral' },
};
const NOT_FRESH: Record<string, string> = {
  UPDATING:
    'Показаны данные последнего успешного расчёта. Они обновятся сами, после этого станет доступна выгрузка.',
  OUTDATED:
    'Обновить расчёт не удалось: показаны прежние данные, выгрузка закрыта. Проверьте раздел «Зарплата AdWave».',
};

type Head = {
  version: string;
  state: string;
  updatedAt: string | null;
  canExport: boolean;
};

/** Отчёт изменился, пока его смотрели: сводка и таблица заменяются вместе. */
export function ReportError({
  error,
  onRefresh,
}: {
  error: unknown;
  onRefresh: () => unknown;
}) {
  if (!error) return null;
  if (isAccessDenied(error)) return <ProtectedError error={error} />;
  return (
    <div>
      <ErrorBanner error={error} />
      <div className="button-row">
        <Button variant="secondary" size="sm" onClick={() => void onRefresh()}>
          {isReportChanged(error) ? 'Обновить отчёт' : 'Повторить'}
        </Button>
      </div>
    </div>
  );
}

/**
 * Общая рамка вкладки отчёта: фильтры и выгрузка, правило отбора, свежесть, число строк.
 * Данных при отказе в доступе на экране не остаётся.
 */
export function ReportShell<
  T extends { summary: Head; rows: { meta: { total: number } } },
>({
  filters,
  onReset,
  rule,
  query,
  rowsLabel,
  exportFile,
  outdated = NOT_FRESH.OUTDATED,
  children,
}: {
  filters: ReactNode;
  onReset?: (() => void) | undefined;
  /** Даты и правило отбора: всегда над таблицей */
  rule: ReactNode;
  query: {
    data: T | undefined;
    error: unknown;
    isPending: boolean;
    isFetching: boolean;
    isPlaceholderData: boolean;
    refetch: () => unknown;
  };
  rowsLabel: string;
  exportFile: (version: string) => Promise<{ blob: Blob; name: string }>;
  /** Что делать, когда данные устарели: у каждого отчёта свой раздел расчёта */
  outdated?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  const download = useMutation({
    mutationFn: exportFile,
    onSuccess: ({ blob, name }) => {
      saveBlob(blob, name);
    },
  });
  const refresh = () => {
    download.reset();
    return query.refetch();
  };
  const denied = isAccessDenied(query.error);
  const data = denied ? undefined : query.data;
  const head = data?.summary;
  const state = head && (STATE[head.state] ?? STATE.CURRENT);
  const fresh = head?.state === 'CURRENT' || head?.state === 'NO_DATA';
  return (
    <div>
      <FilterBar
        {...(onReset ? { onReset } : {})}
        actions={
          <>
            <Button
              variant="ghost"
              loading={query.isFetching && !query.isPending}
              onClick={() => void refresh()}
            >
              Обновить
            </Button>
            {head?.canExport && (
              <Button
                variant="secondary"
                loading={download.isPending}
                disabled={!fresh || query.isPlaceholderData}
                onClick={() => {
                  download.mutate(head.version);
                }}
              >
                Выгрузить в Excel
              </Button>
            )}
          </>
        }
      >
        {filters}
      </FilterBar>
      <p className="muted-line">{rule}</p>
      <ReportError error={query.error ?? download.error} onRefresh={refresh} />
      {query.isPending && <Loading />}
      {data && head && state && (
        <div className="report-table" aria-busy={query.isPlaceholderData}>
          <div className="payroll-summary-head">
            <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
            <span className="muted-line">
              {head.updatedAt
                ? `Последний успешный расчёт: ${formatDateTime(head.updatedAt)}`
                : 'Успешных расчётов ещё не было'}
              {' · '}
              {rowsLabel}: {data.rows.meta.total}
              {query.isPlaceholderData && ' · загружаем новый отбор…'}
            </span>
          </div>
          {!fresh && (
            <p className="hint is-warning">
              {head.state === 'OUTDATED' ? outdated : NOT_FRESH[head.state]}
            </p>
          )}
          {children(data)}
        </div>
      )}
    </div>
  );
}
