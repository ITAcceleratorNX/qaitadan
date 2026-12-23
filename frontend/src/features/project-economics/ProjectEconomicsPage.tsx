import { useState } from 'react';
import { signedMoney } from '../../shared/lib/format';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatDate } from '../../shared/lib/format';
import { DataTable, RowActions } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterBar, FilterSelect } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ProtectedError } from '../../shared/ui/QueryState';
import { useReferences } from '../references/ReferencesContext';
import { economicsApi, type Economics } from './api';
import { EconomicsDetailsModal } from './EconomicsDetailsModal';
import { ActualState, money, NotCalculatedReasons } from './format';

/**
 * Финансы → Экономика проектов (ТЗ финансов §8, ADR-29 D7): план против расчётного
 * факта по договорным периодам. Без суммы договора, профиля или окладов факт
 * «Не рассчитан» с причиной, а не 0.
 */
export default function ProjectEconomicsPage() {
  const { directions } = useReferences();
  const [directionId, setDirectionId] = useState('');
  const [opened, setOpened] = useState<string>();
  const filter = directionId ? { directionId } : {};
  const list = usePagedQuery(
    [...economicsApi.key, 'list', filter],
    (page, signal) => economicsApi.list(filter, page, signal),
    { sensitive: true },
  );

  return (
    <div>
      <FilterBar
        onReset={
          directionId
            ? () => {
                setDirectionId('');
              }
            : undefined
        }
      >
        <FilterSelect
          label="Направление"
          any="Все направления"
          value={directionId}
          onChange={setDirectionId}
          options={directions.map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
        />
      </FilterBar>
      <ProtectedError error={list.error} />
      {!list.error && (
        <DataTable<Economics>
          label="Экономика проектов"
          rows={list.items}
          rowKey={(row) => row.projectPeriodId}
          loading={list.isPending}
          empty={
            <EmptyState
              title="Договорных периодов нет"
              description="Экономика появляется у проектов с договорным периодом."
            />
          }
          columns={[
            {
              key: 'project',
              header: 'Проект',
              render: (row) => (
                <>
                  {row.projectName}
                  <div className="muted-line">
                    Период {row.seqNo}: {formatDate(row.startsOn)} —{' '}
                    {formatDate(row.endsOn)}
                  </div>
                </>
              ),
            },
            {
              key: 'check',
              header: 'Чек',
              align: 'end',
              render: (row) => money(row.checkKzt),
            },
            {
              key: 'plan',
              header: 'Маржа план',
              align: 'end',
              render: (row) => money(row.plan?.margin),
            },
            {
              key: 'actual',
              header: 'Маржа факт',
              align: 'end',
              render: (row) =>
                row.actual.status === 'CALCULATED' ? (
                  money(row.actual.margin)
                ) : (
                  <NotCalculatedReasons actual={row.actual} />
                ),
            },
            {
              key: 'deviation',
              header: 'Отклонение',
              align: 'end',
              render: (row) =>
                row.deviation?.margin ? signedMoney(row.deviation.margin) : '—',
            },
            {
              key: 'state',
              header: 'Факт',
              render: (row) => <ActualState economics={row} />,
            },
          ]}
          actions={(row) => (
            <RowActions
              actions={[
                {
                  label: 'Подробнее',
                  onClick: () => {
                    setOpened(row.projectPeriodId);
                  },
                },
              ]}
            />
          )}
          footer={
            <LoadMore
              shown={list.items.length}
              total={list.total}
              onClick={list.loadMore}
            />
          }
        />
      )}
      {opened && (
        <EconomicsDetailsModal
          periodId={opened}
          onClose={() => {
            setOpened(undefined);
          }}
        />
      )}
    </div>
  );
}
