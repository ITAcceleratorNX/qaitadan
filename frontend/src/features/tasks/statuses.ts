import type { Tone } from '../../shared/ui/Feedback';
import type { KanbanTone } from '../../shared/ui/KanbanBoard';
import type { Task, TaskStatus } from './api';

/** Колонки доски: пять рабочих статусов, отменённые — только в списке. */
export const BOARD_STATUSES = [
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_REVIEW',
  'REWORK',
  'ACCEPTED',
] as const satisfies readonly TaskStatus[];

export const OPEN_STATUSES: readonly TaskStatus[] = [
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_REVIEW',
  'REWORK',
];

export const STATUS_TONE: Record<TaskStatus, Tone & KanbanTone> = {
  ASSIGNED: 'neutral',
  IN_PROGRESS: 'info',
  ON_REVIEW: 'warning',
  REWORK: 'danger',
  ACCEPTED: 'success',
  CANCELLED: 'neutral',
};

export const isOpen = (task: Pick<Task, 'status'>) =>
  OPEN_STATUSES.includes(task.status);

/** Срок прошёл, а задача ещё не принята и не отменена. */
export const isOverdue = (task: Pick<Task, 'status' | 'dueAt'>, now: Date) =>
  isOpen(task) && task.dueAt !== null && new Date(task.dueAt) < now;

/** Учитываемая задача: позиция объёма с единицей — её факт идёт в план (ADR-28 D1). */
export const isCounted = (
  task: Pick<Task, 'scopeItemId' | 'workUnitId' | 'plannedVolume'>,
) => Boolean(task.scopeItemId && task.workUnitId && task.plannedVolume);
