import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ComponentProps, type ReactNode } from 'react';
import type { PageRequest, Page } from '../../shared/api/page';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { Button } from '../../shared/ui/Button';
import { CardDates } from '../../shared/ui/CardDates';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { EntityCard } from '../../shared/ui/EntityCard';
import { StatusBadge } from '../../shared/ui/Feedback';
import { FilterBar, SearchField } from '../../shared/ui/FilterBar';
import { KanbanBoard } from '../../shared/ui/KanbanBoard';
import { LoadMore } from '../../shared/ui/LoadMore';
import { MemberStack } from '../../shared/ui/MemberBadge';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { StatusSelect, type StatusFilter } from '../../shared/ui/StatusSelect';
import { useToast } from '../../shared/ui/Toast';
import { useAuth } from '../auth/AuthContext';
import { DirectionLabel } from '../references/DirectionLabel';
import { useReferences } from '../references/ReferencesContext';
import { PriceHistoryModal } from './PriceHistoryModal';
import { CATALOG_KEY, type CatalogFilter } from './api';

/** Общие поля услуги и пакета на карточке. */
type CatalogCard = {
  id: string;
  name: string;
  isActive: boolean;
  direction: { id: string; name: string } | null;
  validFrom: string | null;
  validTo: string | null;
  responsibleEmployee: {
    id: string;
    fullName: string;
    category: string;
    position: string | null;
  } | null;
};

type CatalogBoardProps<T extends CatalogCard> = {
  /** Ключ кэша списка */
  queryKey: readonly string[];
  searchPlaceholder: string;
  addLabel: string;
  /** «услугу» — для вопроса об архиве */
  accusative: string;
  list: (
    filter: CatalogFilter,
    page: PageRequest,
    signal: AbortSignal,
  ) => Promise<Page<T>>;
  setActive: (id: string, isActive: boolean) => Promise<unknown>;
  renderDetails: (item: T) => ReactNode;
  /** История клиентской цены записи */
  prices: ComponentProps<typeof PriceHistoryModal>['load'];
  /** Форма; item null — создание */
  renderForm: (props: { item: T | null; onClose: () => void }) => ReactNode;
};

/** Доска услуг или пакетов: поиск, архив, направление и карточки. */
export function CatalogBoard<T extends CatalogCard>({
  queryKey,
  searchPlaceholder,
  addLabel,
  accusative,
  list,
  setActive,
  renderDetails,
  prices,
  renderForm,
}: CatalogBoardProps<T>) {
  const { can } = useAuth();
  const { directionId } = useReferences();
  const confirm = useConfirm();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canWrite = can('catalog.write');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  /** undefined — форма закрыта, null — создание */
  const [editing, setEditing] = useState<T | null | undefined>(undefined);
  const [pricesOf, setPricesOf] = useState<T>();

  const filter: CatalogFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    status,
    directionId,
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...queryKey, filter],
    (page, signal) => list(filter, page, signal),
  );
  const move = useMutation({
    mutationFn: ({ item, isActive }: { item: T; isActive: boolean }) =>
      setActive(item.id, isActive),
    onSuccess: (_, { item, isActive }) => {
      toast.success(
        isActive
          ? `Восстановлено из архива: «${item.name}»`
          : `Перенесено в архив: «${item.name}»`,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: CATALOG_KEY }),
  });

  const columns = [
    { id: 'active' as const, title: 'Активные', isActive: true },
    { id: 'archived' as const, title: 'Архив', isActive: false },
  ]
    .filter(({ id }) => status === 'all' || status === id)
    .map(({ id, title, isActive }) => ({
      id,
      title,
      tone: id,
      items: items.filter((item) => item.isActive === isActive),
    }));

  async function changeActive(item: T, isActive: boolean) {
    if (item.isActive === isActive) return;
    const confirmed =
      isActive ||
      (await confirm({
        title: `Отправить в архив ${accusative}?`,
        message: `«${item.name}» больше нельзя будет выбрать в новых записях. Восстановить можно из архива.`,
        confirmLabel: 'В архив',
      }));
    if (confirmed) move.mutate({ item, isActive });
  }

  const filtered = q !== '' || status !== 'active';

  return (
    <div>
      <FilterBar
        onReset={
          filtered
            ? () => {
                setQ('');
                setStatus('active');
              }
            : undefined
        }
        actions={
          canWrite && (
            <Button
              icon="plus"
              onClick={() => {
                setEditing(null);
              }}
            >
              {addLabel}
            </Button>
          )
        }
      >
        <SearchField label={searchPlaceholder} value={q} onChange={setQ} />
        <StatusSelect value={status} onChange={setStatus} />
      </FilterBar>

      <ErrorBanner error={error ?? move.error} />

      {isPending ? (
        <Loading text="Загрузка доски…" />
      ) : (
        <KanbanBoard
          columns={columns}
          canDrag={canWrite}
          onMove={(id, to) => {
            const item = items.find((candidate) => candidate.id === id);
            if (item) void changeActive(item, to === 'active');
          }}
          renderCard={(item) => (
            <EntityCard
              title={item.name}
              archived={!item.isActive}
              direction={<DirectionLabel direction={item.direction} />}
              status={
                !item.isActive && (
                  <StatusBadge tone="neutral">Архив</StatusBadge>
                )
              }
              footer={
                <MemberStack
                  members={
                    item.responsibleEmployee ? [item.responsibleEmployee] : []
                  }
                />
              }
              actions={
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setPricesOf(item);
                    }}
                  >
                    Цены
                  </Button>
                  {canWrite && (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditing(item);
                        }}
                      >
                        Изменить
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void changeActive(item, !item.isActive)}
                      >
                        {item.isActive ? 'В архив' : 'Восстановить'}
                      </Button>
                    </>
                  )}
                </>
              }
            >
              {renderDetails(item)}
              <CardDates validFrom={item.validFrom} validTo={item.validTo} />
            </EntityCard>
          )}
        />
      )}
      <LoadMore shown={items.length} total={total} onClick={loadMore} />

      {pricesOf && (
        <PriceHistoryModal
          title={`Цены: «${pricesOf.name}»`}
          subjectId={pricesOf.id}
          load={prices}
          onClose={() => {
            setPricesOf(undefined);
          }}
        />
      )}
      {editing !== undefined &&
        renderForm({
          item: editing,
          onClose: () => {
            setEditing(undefined);
          },
        })}
    </div>
  );
}
