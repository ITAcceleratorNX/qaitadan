import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { PreliminaryTeamResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { Button } from '../../shared/ui/Button';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { NotSet } from '../../shared/ui/Versions';
import { PROJECTS_KEY } from './api';
import { DealCandidatesModal } from './preliminary/DealCandidatesModal';
import { ProjectDirection } from './ProjectDirection';
import { preliminaryApi } from './teamApi';

/**
 * «Подбор команды»: открытые сделки на согласовании договора (1.8) и сколько кандидатов
 * уже подобрано. Экран сделки при этом не меняется (план, §7).
 */
export default function PreliminaryTeamsTab() {
  const [deal, setDeal] = useState<PreliminaryTeamResponse>();
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...PROJECTS_KEY, 'preliminary'],
    (page, signal) => preliminaryApi.list(page, signal),
  );
  const columns: Column<PreliminaryTeamResponse>[] = [
    {
      key: 'deal',
      header: 'Сделка',
      render: (row) => (
        <Link to={`/sales?deal=${row.dealId}`}>
          №{row.dealNumber} · {row.dealTitle}
        </Link>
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
      key: 'candidates',
      header: 'Кандидатов',
      align: 'end',
      render: ({ candidates }) => candidates,
    },
  ];
  return (
    <div>
      <ErrorBanner error={error} />
      <DataTable
        label="Подбор команды"
        columns={columns}
        rows={items}
        rowKey={({ dealId }) => dealId}
        loading={isPending}
        actions={(row) => (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setDeal(row);
            }}
          >
            Кандидаты
          </Button>
        )}
        empty={
          <EmptyState
            title="Сделок на согласовании договора нет"
            description="Подбор открывается, когда сделка доходит до согласования договора."
          />
        }
      />
      <LoadMore shown={items.length} total={total} onClick={loadMore} />
      {deal && (
        <DealCandidatesModal
          deal={deal}
          onClose={() => {
            setDeal(undefined);
          }}
        />
      )}
    </div>
  );
}
