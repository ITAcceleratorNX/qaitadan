import type { Permission } from '../auth/AuthContext';
import type { Task } from './api';
import { isOpen } from './statuses';

export type TaskActions = {
  start: boolean;
  submit: boolean;
  /** Сдать за исполнителя без учётной записи (В5) */
  submitOnBehalf: boolean;
  review: boolean;
  edit: boolean;
  reassign: boolean;
  cancel: boolean;
  remove: boolean;
};

const NONE: TaskActions = {
  start: false,
  submit: false,
  submitOnBehalf: false,
  review: false,
  edit: false,
  reassign: false,
  cancel: false,
  remove: false,
};

/**
 * Какие кнопки показать на карточке: по правам, статусу и тому, чья задача. Это подсказка:
 * каждое действие всё равно проверяет сервер (ADR-28, переходы — task-policy.ts).
 */
export function taskActions(
  task: Pick<
    Task,
    | 'status'
    | 'assigneeEmployeeId'
    | 'assignerUserId'
    | 'assigneeHasAccount'
    | 'projectId'
    | 'type'
  >,
  can: (permission: Permission) => boolean,
  me: { userId?: string | null; employeeId?: string | null },
): TaskActions {
  // Задачу стратсессии ведёт пункт проекта (ADR-28 D8): руками её не меняют
  if (task.type === 'STRATEGY_SESSION') return NONE;
  const { employeeId } = me;
  const mine = Boolean(employeeId) && employeeId === task.assigneeEmployeeId;
  // Править, принимать, отменять и удалять задачу может только её постановщик
  // (task-reviewer.ts): право task.review без этого сервер отклоняет
  const assigner = Boolean(me.userId) && me.userId === task.assignerUserId;
  const { status } = task;
  const open = isOpen(task);
  const execute = mine && can('task.execute');
  return {
    start: execute && (status === 'ASSIGNED' || status === 'REWORK'),
    submit: execute && (status === 'IN_PROGRESS' || status === 'REWORK'),
    submitOnBehalf:
      assigner &&
      !mine &&
      !task.assigneeHasAccount &&
      can('task.review') &&
      (status === 'ASSIGNED' ||
        status === 'IN_PROGRESS' ||
        status === 'REWORK'),
    // Свою работу не принимают
    review: assigner && !mine && can('task.review') && status === 'ON_REVIEW',
    // На проверке поля закрыты: сначала решение по версии
    edit: assigner && can('task.review') && open && status !== 'ON_REVIEW',
    // Переназначает право task.reassign или постановщик с правом ставить задачи
    reassign:
      (can('task.reassign') || (assigner && can('task.create'))) &&
      open &&
      status !== 'ON_REVIEW' &&
      Boolean(task.projectId),
    cancel: assigner && can('task.cancel') && open && status !== 'ASSIGNED',
    remove: assigner && can('task.delete') && status === 'ASSIGNED',
  };
}
