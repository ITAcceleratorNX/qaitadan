import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, tasksInScope } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { pageWindow, toPage, searchFilter } from '../../../platform/http/page';
import { Prisma } from '@prisma/client';
import { Clock } from '../../../platform/time/clock';
import type { TaskFilter, TaskSort } from '../application/task.types';
import {
  taskInclude,
  mapTask,
  submissionInclude,
  mapSubmission,
  mapComment,
} from './task-mapping';
const NO_ID = '00000000-0000-0000-0000-000000000000';
/** Сортировка списка; `-` — по убыванию, задачи без срока — в конце. */
function taskOrder(sort?: TaskSort): Prisma.TaskOrderByWithRelationInput[] {
  if (!sort) return [{ id: 'asc' }];
  const desc = sort.startsWith('-');
  const field = (desc ? sort.slice(1) : sort) as
    'dueAt' | 'createdAt' | 'updatedAt';
  const direction = desc ? 'desc' : 'asc';
  return [
    field === 'dueAt'
      ? { dueAt: { sort: direction, nulls: 'last' } }
      : { [field]: direction },
    { id: 'asc' },
  ];
}
@Injectable()
export class TaskReader {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly clock: Clock,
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
          projectPeriodId: filter.periodId,
          scopeItemId: filter.scopeItemId,
        },
        ...this.personal(access, filter),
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
        orderBy: taskOrder(filter.sort),
        ...pageWindow(filter),
      }),
      this.txHost.tx.task.count({ where }),
    ]);
    return toPage(rows.map(mapTask), total, filter);
  }
  /** Мои задачи, статусы, срок и просрочка: каждое условие — отдельный элемент AND. */
  private personal(
    access: AccessContext,
    filter: TaskFilter,
  ): Prisma.TaskWhereInput[] {
    const where: Prisma.TaskWhereInput[] = [];
    if (filter.assignee === 'me')
      where.push({ assigneeEmployeeId: access.employeeId ?? NO_ID });
    if (filter.assigner === 'me') where.push({ assignerUserId: access.userId });
    if (filter.statuses?.length)
      where.push({ status: { in: [...filter.statuses] } });
    if (filter.dueFrom || filter.dueTo)
      where.push({
        dueAt: {
          ...(filter.dueFrom && { gte: new Date(filter.dueFrom) }),
          ...(filter.dueTo && { lte: new Date(filter.dueTo) }),
        },
      });
    if (filter.overdue)
      where.push({
        dueAt: { lt: this.clock.now() },
        status: { in: ['ASSIGNED', 'IN_PROGRESS', 'REWORK'] },
      });
    return where;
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
  async comments(taskId: string) {
    const rows = await this.txHost.tx.taskComment.findMany({
      where: { taskId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 500,
      include: { author: { select: { fullName: true } } },
    });
    return rows.reverse().map(mapComment);
  }
  async names(userIds: readonly string[], employeeIds: readonly string[]) {
    const db = this.txHost.tx;
    const [users, employees] = await Promise.all([
      userIds.length
        ? db.user.findMany({
            where: { id: { in: [...userIds] } },
            select: { id: true, fullName: true },
          })
        : [],
      employeeIds.length
        ? db.employee.findMany({
            where: { id: { in: [...employeeIds] } },
            select: { id: true, fullName: true },
          })
        : [],
    ]);
    return new Map([...users, ...employees].map((r) => [r.id, r.fullName]));
  }
  async addComment(taskId: string, authorId: string, body: string) {
    const row = await this.txHost.tx.taskComment.create({
      data: { taskId, authorId, body: body.trim() },
      include: { author: { select: { fullName: true } } },
    });
    return mapComment(row);
  }
}
