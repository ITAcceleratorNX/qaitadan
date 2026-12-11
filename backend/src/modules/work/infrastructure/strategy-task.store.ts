import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  StrategyTaskStore,
  type StrategyTaskState,
} from '../application/strategy-task.store';
import type { TaskStatus } from '../domain/task-policy';

const TITLE = 'Провести стратсессию';
const SELECT = {
  id: true,
  status: true,
  assignerUserId: true,
  assigneeEmployeeId: true,
} as const;

/** Системная задача стратсессии: строки задачи, истории, версии и приёмки (ADR-28 D8). */
@Injectable()
export class PrismaStrategyTaskStore extends StrategyTaskStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  find(projectId: string) {
    return this.txHost.tx.task.findFirst({
      where: { projectId, type: 'STRATEGY_SESSION' },
      select: SELECT,
    });
  }
  async employeeOf(userId: string) {
    const row = await this.txHost.tx.employee.findFirst({
      where: { userId, isActive: true },
      select: { id: true },
    });
    return row?.id ?? null;
  }
  async create(projectId: string, ownerUserId: string, employeeId: string) {
    const task = await this.txHost.tx.task.create({
      data: {
        title: TITLE,
        description:
          'Системная задача: статус меняют назначение, перенос и проведение стратсессии в карточке проекта.',
        type: 'STRATEGY_SESSION',
        projectId,
        assignerUserId: ownerUserId,
        assigneeEmployeeId: employeeId,
        createdById: ownerUserId,
        updatedById: ownerUserId,
      },
      select: SELECT,
    });
    await this.history(task.id, null, 'ASSIGNED', ownerUserId);
    return task;
  }
  async move(task: StrategyTaskState, to: TaskStatus, actorId: string) {
    const after = await this.update(task.id, { status: to }, actorId);
    await this.history(task.id, task.status, to, actorId);
    return after;
  }
  async reassign(
    task: StrategyTaskState,
    ownerUserId: string,
    employeeId: string,
    actorId: string,
  ) {
    const after = await this.update(
      task.id,
      {
        status: 'ASSIGNED',
        assignerUserId: ownerUserId,
        assigneeEmployeeId: employeeId,
      },
      actorId,
    );
    // Смена постановщика в «Поставлена» статуса не меняет — строки истории нет
    if (task.status !== 'ASSIGNED')
      await this.history(task.id, task.status, 'ASSIGNED', actorId);
    return after;
  }
  async complete(
    task: StrategyTaskState,
    actorId: string,
    at: Date,
    result = 'Стратсессия проведена',
  ) {
    const db = this.txHost.tx;
    await this.update(
      task.id,
      { status: 'ON_REVIEW', submittedAt: at },
      actorId,
    );
    const seqNo =
      (await db.taskSubmission.count({ where: { taskId: task.id } })) + 1;
    const submission = await db.taskSubmission.create({
      data: {
        taskId: task.id,
        seqNo,
        employeeId: task.assigneeEmployeeId,
        submittedById: actorId,
        submittedAt: at,
        result,
        quantity: '0',
      },
    });
    await this.history(task.id, task.status, 'ON_REVIEW', actorId, at, {
      submissionId: submission.id,
    });
    const after = await this.update(
      task.id,
      { status: 'ACCEPTED', acceptedAt: at },
      actorId,
    );
    // Приёмка — от постановщика, снимок привязок — из задачи: так требует trg_task_acceptances_immutable
    const binding = await db.task.findUniqueOrThrow({
      where: { id: task.id },
      select: { projectPeriodId: true, scopeItemId: true, workUnitId: true },
    });
    await db.taskAcceptance.create({
      data: {
        ...binding,
        taskId: task.id,
        submissionId: submission.id,
        employeeId: task.assigneeEmployeeId,
        acceptedById: task.assignerUserId,
        acceptedAt: at,
        acceptedVolume: '0',
      },
    });
    await this.history(
      task.id,
      'ON_REVIEW',
      'ACCEPTED',
      task.assignerUserId,
      at,
      { submissionId: submission.id },
    );
    return after;
  }
  private update(
    id: string,
    data: {
      status: TaskStatus;
      assignerUserId?: string;
      assigneeEmployeeId?: string;
      submittedAt?: Date;
      acceptedAt?: Date;
    },
    actorId: string,
  ) {
    return this.txHost.tx.task.update({
      where: { id },
      data: { ...data, updatedById: actorId, version: { increment: 1 } },
      select: SELECT,
    });
  }
  private async history(
    taskId: string,
    from: TaskStatus | null,
    to: TaskStatus,
    actorId: string,
    at?: Date,
    extra: { submissionId?: string } = {},
  ) {
    const db = this.txHost.tx;
    const seqNo = (await db.taskStatusHistory.count({ where: { taskId } })) + 1;
    await db.taskStatusHistory.create({
      data: {
        taskId,
        seqNo,
        fromStatus: from,
        toStatus: to,
        changedById: actorId,
        changedAt: at,
        ...extra,
      },
    });
  }
}
