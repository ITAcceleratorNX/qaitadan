import { Link } from 'react-router-dom';
import { formatDateTime, formatQuantity } from '../../shared/lib/format';
import type { Column } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { NotSet } from '../../shared/ui/Versions';
import { useReferences } from '../references/ReferencesContext';
import type { Task } from './api';
import { STATUS_TONE, isOverdue } from './statuses';

/** Колонки списка задач. Задача по сделке показывает только название сделки. */
export function useTaskColumns(now: Date): Column<Task>[] {
  const { label, workUnits } = useReferences();
  const unit = (id: string | null) =>
    workUnits.find((u) => u.id === id)?.name ?? '';
  return [
    {
      key: 'title',
      header: 'Задача',
      render: (task) => (
        <>
          <Link to={`/tasks/${task.id}`}>{task.title}</Link>
          <div className="muted-line">{task.context.title}</div>
        </>
      ),
    },
    {
      key: 'status',
      header: 'Статус',
      render: (task) => (
        <StatusBadge tone={STATUS_TONE[task.status]}>
          {label('taskStatus', task.status)}
        </StatusBadge>
      ),
    },
    { key: 'assignee', header: 'Исполнитель', render: (t) => t.assigneeName },
    { key: 'assigner', header: 'Постановщик', render: (t) => t.assignerName },
    {
      key: 'dueAt',
      header: 'Срок',
      sortable: true,
      render: (task) =>
        task.dueAt ? (
          <>
            {formatDateTime(task.dueAt)}
            {isOverdue(task, now) && (
              <div>
                <StatusBadge tone="danger">Просрочена</StatusBadge>
              </div>
            )}
          </>
        ) : (
          <NotSet />
        ),
    },
    {
      key: 'planned',
      header: 'План',
      align: 'end',
      render: (task) =>
        task.plannedVolume ? (
          `${formatQuantity(task.plannedVolume)} ${unit(task.workUnitId)}`
        ) : (
          <NotSet />
        ),
    },
  ];
}
