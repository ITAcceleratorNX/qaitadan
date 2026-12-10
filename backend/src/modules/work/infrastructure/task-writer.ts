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
  SubmitTask,
  SubmissionRecord,
} from '../application/task.types';
import type { TaskStatus } from '../domain/task-policy';
import {
  taskInclude,
  mapTask,
  mapAcceptance,
  submissionInclude,
  mapSubmission,
} from './task-mapping';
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
        assignmentId: fields.assignmentId ?? null,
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
    submissionId?: string | null,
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
        submissionId,
      },
    });
  }
  /** Новая версия результата: задача уже на проверке, номер — следующий. */
  async submit(
    task: TaskRecord,
    actor: string,
    cmd: SubmitTask,
    quantity: string,
    at: Date,
  ): Promise<SubmissionRecord> {
    const db = this.txHost.tx;
    const seqNo =
      (await db.taskSubmission.count({ where: { taskId: task.id } })) + 1;
    const row = await db.taskSubmission.create({
      data: {
        taskId: task.id,
        seqNo,
        employeeId: task.assigneeEmployeeId,
        submittedById: actor,
        submittedAt: at,
        result: cmd.result?.trim() || null,
        links: [...(cmd.links ?? [])],
        quantity,
        onBehalfReason: cmd.onBehalfReason ?? null,
      },
      select: { id: true },
    });
    if (cmd.items?.length)
      await db.taskSubmissionItem.createMany({
        data: cmd.items.map((item, index) => ({
          submissionId: row.id,
          position: index + 1,
          title: item.title ?? null,
          link: item.link ?? null,
          durationSeconds: item.durationSeconds ?? null,
        })),
      });
    if (cmd.fileIds?.length)
      await db.taskSubmissionFile.createMany({
        data: [...new Set(cmd.fileIds)].map((documentId) => ({
          submissionId: row.id,
          taskId: task.id,
          documentId,
        })),
      });
    return this.submission(row.id);
  }
  async submission(id: string) {
    const row = await this.txHost.tx.taskSubmission.findUniqueOrThrow({
      where: { id },
      include: submissionInclude,
    });
    return mapSubmission(row);
  }
  async latestSubmission(taskId: string) {
    const row = await this.txHost.tx.taskSubmission.findFirst({
      where: { taskId },
      orderBy: { seqNo: 'desc' },
      include: submissionInclude,
    });
    return row && mapSubmission(row);
  }
  /** Приёмка подтверждает версию: объём и снимок назначения и условий оплаты (D4). */
  async accept(
    task: TaskRecord,
    actor: string,
    submission: SubmissionRecord,
    paymentTermId: string | null,
    at: Date,
    comment?: string | null,
  ) {
    const row = await this.txHost.tx.taskAcceptance.create({
      data: {
        taskId: task.id,
        employeeId: task.assigneeEmployeeId,
        acceptedById: actor,
        acceptedAt: at,
        acceptedVolume: submission.quantity,
        workUnitId: task.workUnitId,
        scopeItemId: task.scopeItemId,
        projectPeriodId: task.projectPeriodId,
        submissionId: submission.id,
        assignmentId: task.assignmentId,
        paymentTermId,
        comment,
      },
    });
    return mapAcceptance(row);
  }
}
