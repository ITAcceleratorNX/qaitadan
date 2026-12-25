import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import {
  type NewPayPercent,
  type PayPercentRecord,
  PayPercentStore,
} from '../application/pay-percent.store';

const INCLUDE = {
  createdBy: { select: { fullName: true } },
} satisfies Prisma.AssignmentPayPercentInclude;
type Row = Prisma.AssignmentPayPercentGetPayload<{ include: typeof INCLUDE }>;

@Injectable()
export class PrismaPayPercentStore extends PayPercentStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async list(assignmentId: string, page: PageRequest) {
    const where = { assignmentId };
    const [rows, total] = await Promise.all([
      this.db.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { versionNo: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      this.db.count({ where }),
    ]);
    return toPage(rows.map(record), total, page);
  }

  async get(id: string) {
    return record(
      await this.db.findUniqueOrThrow({ where: { id }, include: INCLUDE }),
    );
  }

  async latest(assignmentId: string, projectPeriodId: string) {
    const row = await this.db.findFirst({
      where: { assignmentId, projectPeriodId },
      orderBy: { versionNo: 'desc' },
      include: INCLUDE,
    });
    return row && record(row);
  }

  async append(fields: NewPayPercent) {
    return record(await this.db.create({ data: fields, include: INCLUDE }));
  }

  async period(projectId: string, id: string) {
    const row = await this.txHost.tx.projectPeriod.findFirst({
      where: { id, projectId },
      select: { startsOn: true, endsOn: true },
    });
    return (
      row && {
        startsOn: utcToBusinessDate(row.startsOn),
        endsOn: utcToBusinessDate(row.endsOn),
      }
    );
  }

  private get db() {
    return this.txHost.tx.assignmentPayPercent;
  }
}

const record = (row: Row): PayPercentRecord => ({
  id: row.id,
  projectPeriodId: row.projectPeriodId,
  versionNo: row.versionNo,
  source: row.source,
  percent: row.percent?.toString() ?? null,
  reason: row.reason,
  createdByName: row.createdBy.fullName,
  createdAt: row.createdAt.toISOString(),
});
