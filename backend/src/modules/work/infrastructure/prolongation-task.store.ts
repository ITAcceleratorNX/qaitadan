import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type CallEventSource,
  ProlongationTaskStore,
  type ProlongationTaskSource,
  type ProlongationTaskState,
} from '../application/prolongation-task.store';

const TITLE = 'Подготовить отчёт и созвон';
const CALL_MINUTES = 60;
const SELECT = {
  id: true,
  status: true,
  assignerUserId: true,
  assigneeEmployeeId: true,
  dueAt: true,
} as const;

@Injectable()
export class PrismaProlongationTaskStore extends ProlongationTaskStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  find(periodId: string) {
    return this.txHost.tx.task.findFirst({
      where: { projectPeriodId: periodId, type: 'PROLONGATION_REPORT' },
      select: SELECT,
    });
  }
  async create(source: ProlongationTaskSource) {
    const db = this.txHost.tx;
    const task = await db.task.create({
      data: {
        title: TITLE,
        description: `Системная задача пролонгации проекта «${source.projectName}»: предварительный итоговый отчёт, созвон с клиентом и итог в карточке пролонгации. Закрывается, когда итог записан.`,
        type: 'PROLONGATION_REPORT',
        projectId: source.projectId,
        projectPeriodId: source.periodId,
        dueAt: source.dueAt,
        assignerUserId: source.ownerUserId,
        assigneeEmployeeId: source.ownerEmployeeId,
        createdById: source.ownerUserId,
        updatedById: source.ownerUserId,
      },
      select: SELECT,
    });
    await db.taskStatusHistory.create({
      data: {
        taskId: task.id,
        seqNo: 1,
        fromStatus: null,
        toStatus: 'ASSIGNED',
        changedById: source.ownerUserId,
      },
    });
    return task;
  }
  setDue(task: ProlongationTaskState, dueAt: Date, actorId: string) {
    return this.txHost.tx.task.update({
      where: { id: task.id },
      data: { dueAt, updatedById: actorId, version: { increment: 1 } },
      select: SELECT,
    });
  }
  async createCallEvent(source: CallEventSource) {
    const event = await this.txHost.tx.event.create({
      data: {
        type: 'REPORT_CALL',
        projectId: source.projectId,
        clientId: source.clientId,
        title: `Созвон по пролонгации: ${source.projectName}`,
        startsAt: source.startsAt,
        endsAt: new Date(source.startsAt.getTime() + CALL_MINUTES * 60_000),
        createdById: source.ownerUserId,
        updatedById: source.ownerUserId,
        participants: { create: [{ userId: source.ownerUserId }] },
      },
      select: { id: true },
    });
    return event.id;
  }
  async moveCallEvent(eventId: string, startsAt: Date, actorId: string) {
    const event = await this.txHost.tx.event.findUnique({
      where: { id: eventId },
      select: { startsAt: true, status: true },
    });
    if (
      !event ||
      event.status === 'CANCELLED' ||
      event.status === 'COMPLETED' ||
      event.startsAt.getTime() === startsAt.getTime()
    )
      return null;
    await this.txHost.tx.event.update({
      where: { id: eventId },
      data: {
        startsAt,
        endsAt: new Date(startsAt.getTime() + CALL_MINUTES * 60_000),
        updatedById: actorId,
        version: { increment: 1 },
      },
    });
    return { before: event.startsAt, after: startsAt };
  }
}
