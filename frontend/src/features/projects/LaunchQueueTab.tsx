import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { LaunchQueueItemResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatDate } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { NotSet } from '../../shared/ui/Versions';
import { PROJECTS_KEY, projectsApi } from './api';
import { problemText } from './launchProblems';
import { LaunchModal } from './modals/LaunchModal';
import { ProjectDirection } from './ProjectDirection';

/**
 * «Ожидают запуска» (ADR-27 D1): договоры подписаны, проект не создан. Причины видны
 * сразу, поэтому повтор после исправления — одна кнопка.
 */
export default function LaunchQueueTab() {
  const [launching, setLaunching] = useState<LaunchQueueItemResponse>();
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...PROJECTS_KEY, 'launches'],
    (page, signal) => projectsApi.launches(page, signal),
  );
  const columns: Column<LaunchQueueItemResponse>[] = [
    {
      key: 'deal',
      header: 'Сделка',
      render: (item) => (
        <>
          <Link to={`/sales?deal=${item.dealId}`}>
            №{item.dealNumber} · {item.dealTitle}
          </Link>
          <div className="muted-line">{item.clientName}</div>
        </>
      ),
    },
    {
      key: 'direction',
      header: 'Направление',
      render: ({ directionId }) =>
        directionId ? (
          <ProjectDirection directionId={directionId} />
        ) : (
          <NotSet />
        ),
    },
    {
      key: 'contract',
      header: 'Договор',
      render: ({ contractNumber, signedOn }) => (
        <>
          {contractNumber}
          {signedOn && (
            <div className="muted-line">подписан {formatDate(signedOn)}</div>
          )}
        </>
      ),
    },
    {
      key: 'problems',
      header: 'Чего не хватает',
      render: ({ problems }) =>
        problems.length === 0 ? (
          'Можно запускать'
        ) : (
          <ul>
            {problems.map((problem) => (
              <li key={`${problem.code}-${problem.itemId ?? ''}`}>
                {problemText(problem.code)}
              </li>
            ))}
          </ul>
        ),
    },
  ];
  return (
    <div>
      <ErrorBanner error={error} />
      <DataTable
        label="Ожидают запуска"
        columns={columns}
        rows={items}
        rowKey={({ dealId }) => dealId}
        actions={(item) => (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setLaunching(item);
            }}
          >
            Запустить
          </Button>
        )}
        loading={isPending}
        empty={
          <EmptyState
            title="Все подписанные договоры запущены"
            description="Проект создаётся сам при подписании договора."
          />
        }
      />
      <LoadMore shown={items.length} total={total} onClick={loadMore} />
      {launching && (
        <LaunchModal
          item={launching}
          onClose={() => {
            setLaunching(undefined);
          }}
        />
      )}
    </div>
  );
}
