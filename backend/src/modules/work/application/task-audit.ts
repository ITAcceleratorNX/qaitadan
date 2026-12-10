import { Injectable } from '@nestjs/common';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import type { TaskRecord } from './task.types';
/** Не копируем ФИО, контакты и контекст родителя в аудит задачи. */
function snapshot(task: TaskRecord) {
  return {
    title: task.title,
    description: task.description,
    type: task.type,
    status: task.status,
    dealId: task.dealId,
    projectId: task.projectId,
    projectPeriodId: task.projectPeriodId,
    scopeItemId: task.scopeItemId,
    assignerUserId: task.assignerUserId,
    assigneeEmployeeId: task.assigneeEmployeeId,
    assignmentId: task.assignmentId,
    plannedVolume: task.plannedVolume,
    workUnitId: task.workUnitId,
    dueAt: task.dueAt,
    submittedAt: task.submittedAt,
    acceptedAt: task.acceptedAt,
    cancelledAt: task.cancelledAt,
    cancelReason: task.cancelReason,
    deletedAt: task.deletedAt,
    deletedById: task.deletedById,
  };
}
@Injectable()
export class TaskAudit {
  constructor(private readonly audit: AuditWriter) {}
  record(before: TaskRecord | null, after: TaskRecord) {
    return this.audit.recordChange({
      entityType: 'Task',
      entityId: after.id,
      before: before && snapshot(before),
      after: snapshot(after),
    });
  }
  acceptance(after: object & { id: string }) {
    return this.audit.recordChange({
      entityType: 'TaskAcceptance',
      entityId: after.id,
      before: null,
      after,
    });
  }
}
