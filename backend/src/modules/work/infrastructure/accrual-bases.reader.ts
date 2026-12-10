import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import { pageWindow, toPage } from '../../../platform/http/page';
import {
  type AccrualBasis,
  type AccrualBasisFilter,
  AccrualBases,
} from '../application/accrual-bases';

/** Основания начислений: приёмки в области `accrual.basis.read`, новые сначала. */
@Injectable()
export class PrismaAccrualBases extends AccrualBases {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  async list(access: AccessContext, filter: AccrualBasisFilter) {
    const where: Prisma.TaskAcceptanceWhereInput = {
      AND: [
        scopeWhere<Prisma.TaskAcceptanceWhereInput>(
          access,
          P.ACCRUAL_BASIS_READ,
          {
            direction: (ids) => ({
              task: {
                OR: [
                  { project: { directionId: { in: ids } } },
                  { deal: { directionId: { in: ids } } },
                ],
              },
            }),
            scopes: {
              SELF: ({ employeeId }) => (employeeId ? { employeeId } : null),
            },
          },
        ),
        {
          employeeId: filter.employeeId,
          task: filter.projectId ? { projectId: filter.projectId } : undefined,
          acceptedAt: {
            ...(filter.from && { gte: new Date(filter.from) }),
            ...(filter.to && { lte: new Date(filter.to) }),
          },
        },
      ],
    };
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.taskAcceptance.findMany({
        where,
        include: {
          task: {
            select: {
              title: true,
              projectId: true,
              project: { select: { name: true } },
            },
          },
          employee: { select: { fullName: true } },
          submission: {
            select: {
              items: {
                select: { durationSeconds: true },
                orderBy: { position: 'asc' },
              },
            },
          },
        },
        orderBy: [{ acceptedAt: 'desc' }, { id: 'desc' }],
        ...pageWindow(filter),
      }),
      db.taskAcceptance.count({ where }),
    ]);
    const items: AccrualBasis[] = rows.map((row) => ({
      acceptanceId: row.id,
      taskId: row.taskId,
      taskTitle: row.task.title,
      employeeId: row.employeeId,
      employeeName: row.employee.fullName,
      assignmentId: row.assignmentId,
      projectId: row.task.projectId,
      projectName: row.task.project?.name ?? null,
      projectPeriodId: row.projectPeriodId,
      scopeItemId: row.scopeItemId,
      workUnitId: row.workUnitId,
      quantity: row.acceptedVolume.toString(),
      durations: row.submission.items.flatMap((i) =>
        i.durationSeconds === null ? [] : [i.durationSeconds],
      ),
      acceptedAt: row.acceptedAt,
      acceptedById: row.acceptedById,
      submissionId: row.submissionId,
      paymentTermId: row.paymentTermId,
      rateStatus: row.paymentTermId ? 'AGREED' : 'NOT_AGREED',
    }));
    return toPage(items, total, filter);
  }
}
