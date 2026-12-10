import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { Page, PageRequest } from '../../shared/api/page';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { Button } from '../../shared/ui/Button';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import {
  DataTable,
  RowActions,
  type Column,
  type RowAction,
} from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../shared/ui/Feedback';
import { FilterBar, SearchField } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { StatusSelect, type StatusFilter } from '../../shared/ui/StatusSelect';
import { useToast } from '../../shared/ui/Toast';
import type { ReferenceFilter } from './api';

type ReferenceRow = { id: string; name: string; isActive: boolean };

/** Колонка «Статус»: действующая запись или архив. */
export function activeColumn<T extends ReferenceRow>(): Column<T> {
  return {
    key: 'status',
    header: 'Статус',
    render: ({ isActive }) =>
      isActive ? (
        <StatusBadge tone="success">Активна</StatusBadge>
      ) : (
        <StatusBadge>Архив</StatusBadge>
      ),
  };
}

/** Ключи кэша, которые нужно обновить после изменения: таблица, выбор в формах. */
const RELATED_KEYS = [['references'], ['specializations']] as const;

/**
 * Таблица простого справочника (ТЗ №3 §3): поиск, статус, страницы на сервере,
 * правка в окне и архив с подтверждением. Физически записи не удаляются.
 */
export function ReferenceTable<T extends ReferenceRow>({
  label,
  queryKey,
  list,
  setActive,
  columns,
  canWrite,
  canArchive = () => true,
  addLabel,
  accusative,
  renderForm,
}: {
  /** «Единицы работ» — подпись таблицы и поиска */
  label: string;
  queryKey: readonly string[];
  list: (
    filter: ReferenceFilter,
    page: PageRequest,
    signal: AbortSignal,
  ) => Promise<Page<T>>;
  setActive: (id: string, isActive: boolean) => Promise<unknown>;
  columns: Column<T>[];
  canWrite: boolean;
  /** Системные записи в архив не переносятся */
  canArchive?: (item: T) => boolean;
  /** Без addLabel кнопки создания нет */
  addLabel?: string;
  /** «единицу работ» — для вопроса об архиве */
  accusative: string;
  /** Форма; item null — создание */
  renderForm: (props: { item: T | null; onClose: () => void }) => ReactNode;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  /** undefined — форма закрыта, null — создание */
  const [editing, setEditing] = useState<T | null | undefined>(undefined);

  const filter: ReferenceFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    status,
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
    onSettled: () =>
      Promise.all(
        RELATED_KEYS.map((key) =>
          queryClient.invalidateQueries({ queryKey: key }),
        ),
      ),
  });

  async function changeActive(item: T) {
    const confirmed =
      !item.isActive ||
      (await confirm({
        title: `Перенести ${accusative} в архив?`,
        message: `«${item.name}» нельзя будет выбрать в новых записях. В сохранённых записях связь останется с пометкой «Архив».`,
        confirmLabel: 'В архив',
      }));
    if (confirmed) move.mutate({ item, isActive: !item.isActive });
  }

  function actionsFor(item: T): RowAction[] {
    if (!canWrite) return [];
    return [
      {
        label: 'Изменить',
        onClick: () => {
          setEditing(item);
        },
      },
      (!item.isActive || canArchive(item)) && {
        label: item.isActive ? 'В архив' : 'Восстановить',
        onClick: () => void changeActive(item),
      },
    ].filter((action) => action !== false);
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
          canWrite &&
          addLabel && (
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
        <SearchField label={`Поиск: ${label}`} value={q} onChange={setQ} />
        <StatusSelect value={status} onChange={setStatus} />
      </FilterBar>

      <ErrorBanner error={error ?? move.error} />

      <DataTable
        label={label}
        columns={columns}
        rows={items}
        rowKey={({ id }) => id}
        rowClassName={({ isActive }) => (isActive ? undefined : 'is-archived')}
        actions={
          canWrite
            ? (item) => <RowActions actions={actionsFor(item)} />
            : undefined
        }
        loading={isPending}
        empty={
          <EmptyState
            title="Записей не найдено"
            description={
              filtered ? 'Измените поиск или сбросьте фильтры.' : undefined
            }
          />
        }
      />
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

/** После сохранения формы: таблица и выбор в других формах читают новое. */
export function invalidateReferences(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  return Promise.all(
    RELATED_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: key })),
  );
}
