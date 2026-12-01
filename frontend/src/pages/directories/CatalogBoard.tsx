import { useCallback, useState, type ReactNode } from 'react';
import { errorMessage } from '../../api/client';
import type { CatalogFilter, CatalogItem } from '../../api/catalog';
import type { Page, PageRequest } from '../../api/page';
import type { StatusFilter } from '../../api/references';
import { useAuth } from '../../auth/AuthContext';
import { CardDates } from '../../components/CardDates';
import { KanbanBoard } from '../../components/KanbanBoard';
import { LoadMore } from '../../components/LoadMore';
import { MemberStack } from '../../components/MemberBadge';
import { StatusSelect } from '../../components/StatusSelect';
import { usePagedList } from '../../hooks/usePagedList';
import { useReferences } from '../../references/ReferencesContext';

type CatalogBoardProps<T extends CatalogItem> = {
  searchPlaceholder: string;
  addLabel: string;
  /** «услугу» — для вопроса об архиве */
  accusative: string;
  list: (filter: CatalogFilter & PageRequest) => Promise<Page<T>>;
  setActive: (id: string, isActive: boolean) => Promise<unknown>;
  renderDetails: (item: T) => ReactNode;
  /** Форма; item null — создание */
  renderForm: (props: {
    item: T | null;
    onClose: () => void;
    onSaved: () => void;
  }) => ReactNode;
};

/** Доска услуг или пакетов: поиск, архив, направление и карточки. */
export function CatalogBoard<T extends CatalogItem>({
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
  const canWrite = can('catalog.write');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  /** undefined — форма закрыта, null — создание */
  const [editing, setEditing] = useState<T | null | undefined>(undefined);

  const { items, total, loading, error, setError, reload, loadMore } =
    usePagedList(
      useCallback(
        (page: PageRequest) => list({ q, status, directionId, ...page }),
        [list, q, status, directionId],
      ),
    );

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
    const question = `Отправить в архив ${accusative} «${item.name}»?`;
    if (item.isActive === isActive || (!isActive && !confirm(question))) return;
    try {
      await setActive(item.id, isActive);
      await reload();
    } catch (err) {
      setError(errorMessage(err, 'Действие не выполнено'));
    }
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
            onChange={(e) => setQ(e.target.value)}
          />
          <StatusSelect value={status} onChange={setStatus} />
        </div>
        {canWrite && (
          <button
            className="btn"
            type="button"
            onClick={() => setEditing(null)}
          >
            {addLabel}
          </button>
        )}
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="state">Загрузка доски…</div>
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
                    onClick={() => setEditing(item)}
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
          onClose: () => setEditing(undefined),
          onSaved: () => {
            setEditing(undefined);
            void reload();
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
