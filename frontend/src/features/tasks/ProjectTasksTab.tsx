import { useState } from 'react';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterSelect } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { useRecordPermission } from '../auth/useRecordPermission';
import type { Project } from '../projects/api';
import { Section } from '../projects/card/Section';
import { useReferences } from '../references/ReferencesContext';
import { tasksApi, tasksKey, type TaskFilter } from './api';
import { CreateTaskModal } from './modals/CreateTaskModal';
import { useTaskColumns } from './taskColumns';

/** Задачи проекта: все статусы, сначала ближайшие сроки; постановка — с выбором позиции. */
export function ProjectTasksTab({ project }: { project: Project }) {
  const can = useRecordPermission();
  const { options } = useReferences();
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [now] = useState(() => new Date());
  const filter: TaskFilter = {
    projectId: project.id,
    sort: 'dueAt',
    ...(status && { statuses: status }),
  };
  const list = usePagedQuery(tasksKey(filter), (page, signal) =>
    tasksApi.list(filter, page, signal),
  );
  const columns = useTaskColumns(now);
  const closed =
    project.status === 'COMPLETED' || project.status === 'TERMINATED';
  return (
    <Section
      id="project-tasks"
      title="Задачи"
      action={
        // Ставить задачи можно в проекте своей области: участнику (ASSIGNED) — только
        // в своём проекте. Полную карточку участнику сервер отдаёт только своего проекта,
        // проект «для взятия» её не даёт.
        can('task.create', project, {
          ASSIGNED: project.responsibleUserId !== undefined,
        }) &&
        !closed && (
          <Button
            icon="plus"
            size="sm"
            onClick={() => {
              setCreating(true);
            }}
          >
            Поставить задачу
          </Button>
        )
      }
    >
      <FilterSelect
        label="Статус"
        value={status}
        onChange={setStatus}
        any="Все статусы"
        options={options('taskStatus')}
      />
      <ErrorBanner error={list.error} />
      <DataTable
        label="Задачи проекта"
        columns={columns}
        rows={list.items}
        rowKey={({ id }) => id}
        loading={list.isPending}
        empty={<EmptyState title="Задач по проекту нет" />}
      />
      <LoadMore
        shown={list.items.length}
        total={list.total}
        onClick={list.loadMore}
      />
      {creating && (
        <CreateTaskModal
          project={{
            id: project.id,
            name: project.name ?? '',
            latestPeriodId: project.latestPeriod?.id ?? null,
          }}
          onClose={() => {
            setCreating(false);
          }}
        />
      )}
    </Section>
  );
}
