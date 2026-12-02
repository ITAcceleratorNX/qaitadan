import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, tasksInScope } from '../../../access/policy';
import { claimVersion } from '../../../platform/records';
import type { WorkParent } from '../application/work-parent';
import type {
  NewTask,
  TaskRecord,
  TaskMutation,
} from '../application/task.types';
import type { TaskStatus } from '../domain/task-policy';
import { taskInclude, mapTask, mapAcceptance } from './task-mapping';
@Injectable()
export class TaskWriter {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async create(access: AccessContext, parent: WorkParent, fields: NewTask) {
    const row = await this.txHost.tx.task.create({
      data: {
        title: fields.title,
        description: fields.description,
        type: fields.type,
        projectId: parent.projectId,
        dealId: parent.projectId ? null : parent.dealId,
        projectPeriodId: fields.projectPeriodId,
        scopeItemId: fields.scopeItemId,
        assignerUserId: access.userId,
        createdById: access.userId,
        updatedById: access.userId,
        assigneeEmployeeId: fields.assigneeEmployeeId,
        dueAt: fields.dueAt ? new Date(fields.dueAt) : null,
        workUnitId: fields.workUnitId,
        plannedVolume: fields.plannedVolume,
      },
      include: taskInclude(access),
    });
    return mapTask(row);
  }
  async change(
    access: AccessContext,
    id: string,
    version: number,
    fields: TaskMutation,
  ) {
    const db = this.txHost.tx;
    const scope = tasksInScope(access);
    await claimVersion(
      {
        updateMany: ({ where, data }) =>
          db.task.updateMany({ where: { AND: [where, scope] }, data }),
        count: ({ where }) => db.task.count({ where: { AND: [where, scope] } }),
      },
      id,
      version,
    );
    const row = await db.task.update({
      where: { id },
      data: { ...fields, updatedById: access.userId },
      include: taskInclude(access),
    });
    return mapTask(row);
  }
  async recordStatus(
    task: TaskRecord,
    from: TaskStatus | null,
    userId: string,
    at: Date,
    comment?: string | null,
  ) {
    const db = this.txHost.tx;
    const seqNo =
      (await db.taskStatusHistory.count({ where: { taskId: task.id } })) + 1;
    await db.taskStatusHistory.create({
      data: {
        taskId: task.id,
        seqNo,
        fromStatus: from,
        toStatus: task.status,
        changedById: userId,
        changedAt: at,
        comment,
      },
    });
  }
  async accept(
    task: TaskRecord,
    actor: string,
    volume: string,
    at: Date,
    comment?: string | null,
  ) {
    const row = await this.txHost.tx.taskAcceptance.create({
      data: {
        taskId: task.id,
        employeeId: task.assigneeEmployeeId,
        acceptedById: actor,
        acceptedAt: at,
        acceptedVolume: volume,
        workUnitId: task.workUnitId,
        scopeItemId: task.scopeItemId,
        projectPeriodId: task.projectPeriodId,
        comment,
      },
    });
    return mapAcceptance(row);
  }
}
