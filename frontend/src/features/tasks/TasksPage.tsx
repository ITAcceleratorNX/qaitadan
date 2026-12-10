import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import {
  FilterBar,
  FilterSelect,
  SearchField,
} from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { tasksApi, tasksKey, type TaskFilter } from './api';
import { CreateTaskModal } from './modals/CreateTaskModal';
import { TaskBoard } from './TaskBoard';
import { useTaskColumns } from './taskColumns';
import { OPEN_STATUSES } from './statuses';

type Preset = 'mine' | 'assigned' | 'all';
type View = 'board' | 'list';

const PRESETS: { id: Preset; label: string }[] = [
  { id: 'mine', label: 'Мои' },
  { id: 'assigned', label: 'Поставленные мной' },
  { id: 'all', label: 'Все' },
];

/**
 * Задачник (ADR-28): пресеты «Мои», «Поставленные мной», «Все», доска по статусам или
 * список со сроками. Направление — из шапки. Что видно, решает сервер по области прав.
 */
export default function TasksPage() {
  const { can, user } = useAuth();
  const { directionId, options } = useReferences();
  const navigate = useNavigate();
  const [preset, setPreset] = useState<Preset>(
    user?.employeeId ? 'mine' : 'assigned',
  );
  const [view, setView] = useState<View>('board');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [sort, setSort] = useState<'dueAt' | '-dueAt'>('dueAt');
  const [creating, setCreating] = useState(false);
  const [now] = useState(() => new Date());

  const filter: TaskFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    directionId,
    ...(preset === 'mine' && { assignee: 'me' as const }),
    ...(preset === 'assigned' && { assigner: 'me' as const }),
    ...(view === 'list' && status ? { statuses: status } : {}),
    ...(view === 'board' && {
      statuses: [...OPEN_STATUSES, 'ACCEPTED'].join(','),
    }),
    ...(overdue && { overdue: true }),
    sort,
  };
  const filtered = q !== '' || status !== '' || overdue;

  return (
    <div>
      <div className="view-toggle" role="group" aria-label="Чьи задачи">
        {PRESETS.filter((p) => p.id !== 'mine' || user?.employeeId).map((p) => (
          <Button
            key={p.id}
            size="sm"
            variant={preset === p.id ? 'primary' : 'secondary'}
            aria-pressed={preset === p.id}
            onClick={() => {
              setPreset(p.id);
            }}
          >
            {p.label}
          </Button>
        ))}
      </div>
      <FilterBar
        onReset={
          filtered
            ? () => {
                setQ('');
                setStatus('');
                setOverdue(false);
              }
            : undefined
        }
        actions={
          <>
            <div className="view-toggle" role="group" aria-label="Вид">
              {(['board', 'list'] as const).map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={view === value ? 'primary' : 'secondary'}
                  aria-pressed={view === value}
                  onClick={() => {
                    setView(value);
                  }}
                >
                  {value === 'board' ? 'Доска' : 'Список'}
                </Button>
              ))}
            </div>
            {can('task.create') && (
              <Button
                icon="plus"
                onClick={() => {
                  setCreating(true);
                }}
              >
                Поставить задачу
              </Button>
            )}
          </>
        }
      >
        <SearchField label="Поиск по задачам" value={q} onChange={setQ} />
        {view === 'list' && (
          <FilterSelect
            label="Статус"
            value={status}
            onChange={setStatus}
            any="Все статусы"
            options={options('taskStatus')}
          />
        )}
        <label className="check-line">
          <input
            type="checkbox"
            checked={overdue}
            onChange={(event) => {
              setOverdue(event.target.checked);
            }}
          />
          Только просроченные
        </label>
      </FilterBar>

      {view === 'board' ? (
        <BoardView filter={filter} now={now} />
      ) : (
        <ListView
          filter={filter}
          now={now}
          filtered={filtered}
          onSort={() => {
            setSort(sort === 'dueAt' ? '-dueAt' : 'dueAt');
          }}
        />
      )}
      {creating && (
        <CreateTaskModal
          onClose={() => {
            setCreating(false);
          }}
          onCreated={(id) => {
            void navigate(`/tasks/${id}`);
          }}
        />
      )}
    </div>
  );
}

function BoardView({ filter, now }: { filter: TaskFilter; now: Date }) {
  const board = useQuery({
    queryKey: [...tasksKey(filter), 'board'],
    queryFn: ({ signal }) => tasksApi.all(filter, signal),
  });
  return (
    <>
      <ErrorBanner error={board.error} />
      {board.isPending ? (
        <Loading text="Загрузка доски…" />
      ) : (
        <TaskBoard tasks={board.data ?? []} now={now} />
      )}
    </>
  );
}

function ListView({
  filter,
  now,
  filtered,
  onSort,
}: {
  filter: TaskFilter;
  now: Date;
  filtered: boolean;
  onSort: () => void;
}) {
  const list = usePagedQuery(tasksKey(filter), (page, signal) =>
    tasksApi.list(filter, page, signal),
  );
  const columns = useTaskColumns(now);
  const sort = filter.sort ?? 'dueAt';
  return (
    <>
      <ErrorBanner error={list.error} />
      <DataTable
        label="Задачи"
        columns={columns}
        rows={list.items}
        rowKey={({ id }) => id}
        loading={list.isPending}
        sort={{
          key: sort.replace('-', ''),
          direction: sort.startsWith('-') ? 'desc' : 'asc',
        }}
        onSort={onSort}
        empty={
          <EmptyState
            title="Задач нет"
            description={
              filtered
                ? 'Измените поиск или сбросьте фильтры.'
                : 'Здесь появятся задачи, которые вы поставили или получили.'
            }
          />
        }
      />
      <LoadMore
        shown={list.items.length}
        total={list.total}
        onClick={list.loadMore}
      />
    </>
  );
}
