import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, tasksInScope } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { pageWindow, toPage, searchFilter } from '../../../platform/http/page';
import type { TaskFilter } from '../application/task.types';
import {
  taskInclude,
  mapTask,
  submissionInclude,
  mapSubmission,
} from './task-mapping';
@Injectable()
export class TaskReader {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async get(access: AccessContext, id: string) {
    const row = await this.txHost.tx.task.findFirst({
      where: { AND: [{ id }, tasksInScope(access)] },
      include: taskInclude(access),
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return mapTask(row);
  }
  async list(access: AccessContext, filter: TaskFilter) {
    const where = {
      AND: [
        tasksInScope(access),
        {
          projectId: filter.projectId,
          dealId: filter.dealId,
          assigneeEmployeeId: filter.assigneeEmployeeId,
          status: filter.status,
          title: searchFilter(filter.q),
        },
        ...(filter.directionId
          ? [
              {
                OR: [
                  { project: { directionId: filter.directionId } },
                  { deal: { directionId: filter.directionId } },
                ],
              },
            ]
          : []),
      ],
    };
    const [rows, total] = await Promise.all([
      this.txHost.tx.task.findMany({
        where,
        include: taskInclude(access),
        orderBy: { id: 'asc' },
        ...pageWindow(filter),
      }),
      this.txHost.tx.task.count({ where }),
    ]);
    return toPage(rows.map(mapTask), total, filter);
  }
  async history(id: string, limit: number, after?: string) {
    const db = this.txHost.tx;
    const cursor = after
      ? await db.taskStatusHistory.findFirst({
          where: { id: after, taskId: id },
          select: { seqNo: true },
        })
      : null;
    if (after && !cursor) throw new DomainError('NOT_FOUND');
    const rows = await db.taskStatusHistory.findMany({
      where: { taskId: id, ...(cursor ? { seqNo: { gt: cursor.seqNo } } : {}) },
      orderBy: { seqNo: 'asc' },
      take: limit + 1,
    });
    return {
      items: rows.slice(0, limit),
      nextCursor: rows.length > limit ? (rows[limit - 1]?.id ?? null) : null,
    };
  }
  /** Все версии результата: старые не скрываются после возврата (ТЗ §6). */
  async submissions(taskId: string) {
    const rows = await this.txHost.tx.taskSubmission.findMany({
      where: { taskId },
      orderBy: { seqNo: 'desc' },
      include: submissionInclude,
    });
    return rows.map(mapSubmission);
  }
}
