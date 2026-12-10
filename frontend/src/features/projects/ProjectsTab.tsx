import { useQuery } from '@tanstack/react-query';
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

/**
 * Реестр проектов (ТЗ проектов §3): поиск, статус, ответственный; направление — из шапки.
 * Ответственных предлагает сервер — только из проектов, которые пользователь видит.
 */
export default function ProjectsTab() {
  const { user } = useAuth();
  const { directionId, options } = useReferences();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<ProjectStatus | ''>('');
  const [responsible, setResponsible] = useState('');
  const responsibles = useQuery({
    queryKey: [...PROJECTS_KEY, 'responsibles'],
    queryFn: ({ signal }) => projectsApi.responsibles(signal),
    staleTime: 60_000,
  });
  const filter: ProjectFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    status: status || undefined,
    directionId,
    responsibleUserId: responsible || undefined,
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...PROJECTS_KEY, 'list', filter],
    (page, signal) => projectsApi.list(filter, page, signal),
  );
  const columns = useProjectColumns();
  const filtered = q !== '' || status !== '' || responsible !== '';

  return (
    <div>
      <FilterBar
        onReset={
          filtered
            ? () => {
                setQ('');
                setStatus('');
                setResponsible('');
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
        <FilterSelect
          label="Ответственный"
          value={responsible}
          onChange={setResponsible}
          any="Все ответственные"
          options={(responsibles.data ?? []).map(({ id, fullName }) => ({
            value: id,
            label: id === user?.id ? `${fullName} (вы)` : fullName,
          }))}
        />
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
