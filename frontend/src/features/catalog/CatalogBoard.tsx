import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { PageRequest, Page } from '../../shared/api/page';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { CardDates } from '../../shared/ui/CardDates';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { KanbanBoard } from '../../shared/ui/KanbanBoard';
import { LoadMore } from '../../shared/ui/LoadMore';
import { MemberStack } from '../../shared/ui/MemberBadge';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { StatusSelect, type StatusFilter } from '../../shared/ui/StatusSelect';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { CATALOG_KEY, type CatalogFilter } from './api';

/** Общие поля услуги и пакета на карточке. */
type CatalogCard = {
  id: string;
  name: string;
  isActive: boolean;
  direction: { name: string } | null;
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
  renderForm,
}: CatalogBoardProps<T>) {
  const { can } = useAuth();
  const { directionId } = useReferences();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const canWrite = can('catalog.write');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  /** undefined — форма закрыта, null — создание */
  const [editing, setEditing] = useState<T | null | undefined>(undefined);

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
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      setActive(id, isActive),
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
    if (confirmed) move.mutate({ id: item.id, isActive });
  }

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <input
            className="search"
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
            }}
          />
          <StatusSelect value={status} onChange={setStatus} />
        </div>
        {canWrite && (
          <button
            className="btn"
            type="button"
            onClick={() => {
              setEditing(null);
            }}
          >
            {addLabel}
          </button>
        )}
      </div>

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
            <article className={`lead-card ${item.isActive ? '' : 'archived'}`}>
              <h4 className="lead-card-title">{item.name}</h4>
              <div className="lead-card-meta">
                <CardRow label="Направление">
                  {item.direction?.name ?? 'Все'}
                </CardRow>
                {renderDetails(item)}
              </div>
              <CardDates validFrom={item.validFrom} validTo={item.validTo} />
              <div className="lead-card-members">
                <MemberStack
                  members={
                    item.responsibleEmployee ? [item.responsibleEmployee] : []
                  }
                />
              </div>
              {canWrite && (
                <div className="lead-card-actions">
                  <button
                    className="btn btn-ghost"
                    type="button"
                    onClick={() => {
                      setEditing(item);
                    }}
                  >
                    Изменить
                  </button>
                  <button
                    className="btn btn-ghost"
                    type="button"
                    onClick={() => void changeActive(item, !item.isActive)}
                  >
                    {item.isActive ? 'В архив' : 'Восстановить'}
                  </button>
                </div>
              )}
            </article>
          )}
        />
      )}
      <LoadMore shown={items.length} total={total} onClick={loadMore} />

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

export function CardRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="lead-card-row">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}
