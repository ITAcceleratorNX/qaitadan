import { useState } from 'react';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import {
  FilterBar,
  FilterSelect,
  SearchField,
} from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import {
  PROJECTS_KEY,
  projectsApi,
  type ProjectFilter,
  type ProjectStatus,
} from './api';
import { useProjectColumns } from './projectColumns';

/** Реестр проектов (ТЗ проектов §3): поиск, статус, «мои»; направление — из шапки. */
export default function ProjectsTab() {
  const { user } = useAuth();
  const { directionId, options } = useReferences();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<ProjectStatus | ''>('');
  const [mine, setMine] = useState(false);
  const filter: ProjectFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    status: status || undefined,
    directionId,
    responsibleUserId: mine ? user?.id : undefined,
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...PROJECTS_KEY, 'list', filter],
    (page, signal) => projectsApi.list(filter, page, signal),
  );
  const columns = useProjectColumns();
  const filtered = q !== '' || status !== '' || mine;

  return (
    <div>
      <FilterBar
        onReset={
          filtered
            ? () => {
                setQ('');
                setStatus('');
                setMine(false);
              }
            : undefined
        }
      >
        <SearchField label="Поиск по проектам" value={q} onChange={setQ} />
        <FilterSelect
          label="Статус"
          value={status}
          onChange={(value) => {
            setStatus(value as ProjectStatus | '');
          }}
          any="Все статусы"
          options={options('projectStatus')}
        />
        <label className="check-line">
          <input
            type="checkbox"
            checked={mine}
            onChange={(event) => {
              setMine(event.target.checked);
            }}
          />
          Где я ответственный
        </label>
      </FilterBar>
      <ErrorBanner error={error} />
      <DataTable
        label="Проекты"
        columns={columns}
        rows={items}
        rowKey={({ id }) => id}
        loading={isPending}
        empty={
          <EmptyState
            title="Проекты не найдены"
            description={
              filtered
                ? 'Измените поиск или сбросьте фильтры.'
                : 'Проект появляется после подписания договора.'
            }
          />
        }
      />
      <LoadMore shown={items.length} total={total} onClick={loadMore} />
    </div>
  );
}
