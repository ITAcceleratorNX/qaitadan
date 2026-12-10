import { Link } from 'react-router-dom';
import { formatDateTime, formatQuantity } from '../../shared/lib/format';
import { CardRow, EntityCard } from '../../shared/ui/EntityCard';
import { StatusBadge } from '../../shared/ui/Feedback';
import { KanbanBoard, type KanbanColumn } from '../../shared/ui/KanbanBoard';
import { useReferences } from '../references/ReferencesContext';
import type { Task, TaskStatus } from './api';
import { BOARD_STATUSES, STATUS_TONE, isOverdue } from './statuses';

type BoardStatus = (typeof BOARD_STATUSES)[number];

/** Карточка задачи на доске и в списках карточек: контекст, исполнитель, срок, план. */
export function TaskTile({ task, now }: { task: Task; now: Date }) {
  const { workUnits } = useReferences();
  const unit = workUnits.find((u) => u.id === task.workUnitId)?.name;
  const overdue = isOverdue(task, now);
  return (
    <EntityCard
      title={task.title}
      status={overdue && <StatusBadge tone="danger">Просрочена</StatusBadge>}
      footer={
        <Link className="muted-line" to={`/tasks/${task.id}`}>
          Открыть задачу
        </Link>
      }
    >
      <CardRow label={task.projectId ? 'Проект' : 'Сделка'}>
        {task.context.title}
      </CardRow>
      <CardRow label="Исполнитель">{task.assigneeName}</CardRow>
      {task.dueAt && (
        <CardRow label="Срок">{formatDateTime(task.dueAt)}</CardRow>
      )}
      {task.plannedVolume && (
        <CardRow label="План">
          {formatQuantity(task.plannedVolume)} {unit ?? ''}
        </CardRow>
      )}
    </EntityCard>
  );
}

/**
 * Доска: пять колонок статусов. Перетаскивания нет: переход требует данных (результат,
 * комментарий возврата) и проверок, поэтому он — кнопкой в карточке задачи.
 */
export function TaskBoard({
  tasks,
  now,
}: {
  tasks: readonly Task[];
  now: Date;
}) {
  const { label } = useReferences();
  const columns: KanbanColumn<Task, BoardStatus>[] = BOARD_STATUSES.map(
    (status) => ({
      id: status,
      title: label('taskStatus', status),
      tone: STATUS_TONE[status as TaskStatus],
      items: tasks.filter((task) => task.status === status),
    }),
  );
  return (
    <KanbanBoard
      columns={columns}
      emptyText="Задач нет"
      renderCard={(task) => <TaskTile task={task} now={now} />}
    />
  );
}
