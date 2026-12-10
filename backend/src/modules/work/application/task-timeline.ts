import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { AuditReader } from '../../../platform/audit/audit-reader';
import type { TaskStatus } from '../domain/task-policy';
import { TaskRepository } from './task.repository';

/**
 * Поля карточки в ленте. Статус и его даты показывает история переходов, привязку и
 * тип задачи не меняют. Люди в журнале — id, имена подставляются при чтении (§12.4).
 */
const FIELDS = [
  'title',
  'description',
  'dueAt',
  'plannedVolume',
  'assigneeEmployeeId',
  'assignmentId',
  'assignerUserId',
] as const;
const EMPLOYEE_FIELDS = new Set(['assigneeEmployeeId']);
const USER_FIELDS = new Set(['assignerUserId']);

export interface TaskFieldChange {
  readonly field: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly fromLabel?: string | null;
  readonly toLabel?: string | null;
}
export interface TaskTimelineEntry {
  readonly id: string;
  readonly kind: 'STATUS' | 'COMMENT' | 'CHANGE';
  readonly at: Date;
  readonly actorUserId: string | null;
  readonly actorName: string | null;
  readonly fromStatus?: TaskStatus | null;
  readonly toStatus?: TaskStatus;
  readonly comment?: string | null;
  readonly submissionId?: string | null;
  readonly body?: string;
  readonly changes?: readonly TaskFieldChange[];
}

/**
 * Лента задачи (ADR-28 D6): переходы с комментариями и версиями, комментарии и правки
 * полей из `audit_log` по времени. Все три источника только дополняются.
 */
@Injectable()
export class TaskTimeline {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly audit: AuditReader,
  ) {}
  async list(access: AccessContext, taskId: string) {
    await this.tasks.get(access, taskId);
    const [history, comments, audit] = await Promise.all([
      this.tasks.history(taskId, 500),
      this.tasks.comments(taskId),
      this.audit.find({ entityType: 'Task', entityId: taskId }, { limit: 200 }),
    ]);
    const edits = audit.items
      .filter((e) => e.action !== 'CREATE')
      .map((e) => ({ entry: e, changes: fieldChanges(e.changes) }))
      .filter(({ changes }) => changes.length > 0);
    const userIds = new Set<string>();
    const employeeIds = new Set<string>();
    history.items.forEach((h) => userIds.add(h.changedById));
    for (const { entry, changes } of edits) {
      if (entry.actorUserId) userIds.add(entry.actorUserId);
      for (const c of changes) {
        const set = EMPLOYEE_FIELDS.has(c.field)
          ? employeeIds
          : USER_FIELDS.has(c.field)
            ? userIds
            : null;
        if (c.from) set?.add(c.from);
        if (c.to) set?.add(c.to);
      }
    }
    const names = await this.tasks.names([...userIds], [...employeeIds]);
    const label = (field: string, id: string | null) =>
      id && (EMPLOYEE_FIELDS.has(field) || USER_FIELDS.has(field))
        ? (names.get(id) ?? null)
        : undefined;
    const entries: TaskTimelineEntry[] = [
      ...history.items.map((h) => ({
        id: `status:${h.id}`,
        kind: 'STATUS' as const,
        at: h.changedAt,
        actorUserId: h.changedById,
        actorName: names.get(h.changedById) ?? null,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        comment: h.comment,
        submissionId: h.submissionId,
      })),
      ...comments.map((c) => ({
        id: `comment:${c.id}`,
        kind: 'COMMENT' as const,
        at: c.createdAt,
        actorUserId: c.authorId,
        actorName: c.authorName,
        body: c.body,
      })),
      ...edits.map(({ entry, changes }) => ({
        id: `change:${entry.id}`,
        kind: 'CHANGE' as const,
        at: entry.occurredAt,
        actorUserId: entry.actorUserId,
        actorName: entry.actorUserId
          ? (names.get(entry.actorUserId) ?? null)
          : null,
        changes: changes.map((c) => ({
          ...c,
          ...(label(c.field, c.from) !== undefined && {
            fromLabel: label(c.field, c.from),
            toLabel: label(c.field, c.to),
          }),
        })),
      })),
    ];
    return entries.sort((a, b) => a.at.getTime() - b.at.getTime());
  }
}

function fieldChanges(raw: unknown): TaskFieldChange[] {
  if (!raw || typeof raw !== 'object') return [];
  const diff = raw as Record<string, { from?: unknown; to?: unknown }>;
  return FIELDS.filter((field) => field in diff).map((field) => ({
    field,
    from: text(diff[field]?.from),
    to: text(diff[field]?.to),
  }));
}
function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
}
