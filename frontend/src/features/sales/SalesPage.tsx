import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { Button } from '../../shared/ui/Button';
import { DataTable, RowActions } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterBar, SearchField } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { DEALS_KEY, dealsApi, type DealFilter } from './api';
import { DealBoard, type BoardMove } from './DealBoard';
import { DealCard } from './DealCard';
import { LoseModal, StageModal } from './modals';
import { useDealColumns } from './dealColumns';
import { NewDealModal } from './NewDealModal';
import {
  commonFilter,
  DEFAULT_FILTERS,
  DealFilterFields,
  type DealFilters,
} from './DealFilters';

type View = 'board' | 'table';
/**
 * Раздел «Продажи»: воронка (Kanban) и таблица сделок. Видны только доступные сделки,
 * поэтому счётчики и суммы — тоже только по ним. Карточка открывается по ?deal=.
 */
export default function SalesPage() {
  const { can } = useAuth();
  const { directionId } = useReferences();
  const [params, setParams] = useSearchParams();
  const openId = params.get('deal');
  const [view, setView] = useState<View>('board');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [showLost, setShowLost] = useState(false);
  const [creating, setCreating] = useState(false);
  const [move, setMove] = useState<BoardMove | null>(null);

  const search = useDebouncedValue(q.trim()) || undefined;
  const boardFilter: DealFilter = {
    q: search,
    directionId,
    ...commonFilter(filters),
  };
  const board = useQuery({
    queryKey: [...DEALS_KEY, 'board', boardFilter],
    queryFn: ({ signal }) => dealsApi.all(boardFilter, signal),
    enabled: view === 'board',
  });
  // Версия сделки — из свежих данных воронки: после отправки КП или другого
  // действия она уже изменилась, а снимок карточки в момент перетаскивания — нет.
  const movingDeal =
    move && (board.data?.find((d) => d.id === move.deal.id) ?? move.deal);
  const tableFilter: DealFilter = {
    ...boardFilter,
    stage: filters.stage || undefined,
    status: filters.status || undefined,
  };
  const table = usePagedQuery(
    [...DEALS_KEY, 'list', tableFilter],
    (page, signal) => dealsApi.list(tableFilter, page, signal),
  );
  const columns = useDealColumns();

  const open = (id: string | null) => {
    setParams(id ? { deal: id } : {});
  };
  const filtered =
    q !== '' ||
    Object.entries(filters).some(
      ([key, value]) => DEFAULT_FILTERS[key as keyof DealFilters] !== value,
    );

  return (
    <div>
      <FilterBar
        onReset={
          filtered
            ? () => {
                setQ('');
                setFilters(DEFAULT_FILTERS);
              }
            : undefined
        }
        actions={
          <>
            <div className="view-toggle" role="group" aria-label="Вид">
              {(['board', 'table'] as const).map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={view === value ? 'primary' : 'secondary'}
                  aria-pressed={view === value}
                  onClick={() => {
                    setView(value);
                  }}
                >
                  {value === 'board' ? 'Воронка' : 'Таблица'}
                </Button>
              ))}
            </div>
            {can('deal.write') && (
              <Button
                icon="plus"
                onClick={() => {
                  setCreating(true);
                }}
              >
                Новая заявка
              </Button>
            )}
          </>
        }
      >
        <SearchField label="Поиск по сделкам" value={q} onChange={setQ} />
        {view === 'board' ? (
          <label className="check-line">
            <input
              type="checkbox"
              checked={showLost}
              onChange={(event) => {
                setShowLost(event.target.checked);
              }}
            />
            Показать отказы
          </label>
        ) : null}
        <DealFilterFields
          value={filters}
          onChange={setFilters}
          table={view === 'table'}
        />
      </FilterBar>

      {view === 'board' ? (
        <>
          <ErrorBanner error={board.error} />
          {board.isPending ? (
            <Loading />
          ) : (
            <DealBoard
              deals={board.data ?? []}
              showLost={showLost}
              onOpen={(deal) => {
                open(deal.id);
              }}
              onMove={setMove}
            />
          )}
        </>
      ) : (
        <>
          <ErrorBanner error={table.error} />
          <DataTable
            label="Сделки"
            columns={columns}
            rows={table.items}
            rowKey={({ id }) => id}
            rowClassName={({ status: s }) =>
              s === 'LOST' ? 'is-archived' : undefined
            }
            actions={(deal) => (
              <RowActions
                actions={[
                  {
                    label: 'Открыть',
                    onClick: () => {
                      open(deal.id);
                    },
                  },
                ]}
              />
            )}
            loading={table.isPending}
            empty={
              <EmptyState
                title="Сделки не найдены"
                description={
                  filtered
                    ? 'Измените поиск или сбросьте фильтры.'
                    : 'Новые заявки появятся здесь.'
                }
              />
            }
          />
          <LoadMore
            shown={table.items.length}
            total={table.total}
            onClick={table.loadMore}
          />
        </>
      )}

      {openId && !move && (
        <DealCard
          dealId={openId}
          onClose={() => {
            open(null);
          }}
        />
      )}
      {creating && (
        <NewDealModal
          onCreated={(deal) => {
            setCreating(false);
            open(deal.id);
          }}
          onClose={() => {
            setCreating(false);
          }}
        />
      )}
      {move &&
        (move.to === 'LOST' ? (
          <LoseModal
            deal={movingDeal ?? move.deal}
            onClose={() => {
              setMove(null);
            }}
          />
        ) : (
          <StageModal
            deal={movingDeal ?? move.deal}
            to={move.to}
            onClose={() => {
              setMove(null);
            }}
          />
        ))}
    </div>
  );
}
