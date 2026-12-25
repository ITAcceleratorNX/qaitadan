import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  AccrualPeriodStore,
  type MonthReadiness,
  type PeriodChange,
  type PeriodRow,
} from '../application/accrual-period-store';

const day = utcToBusinessDate;

export function presentPeriod(
  row: Prisma.AccrualPeriodGetPayload<object>,
): PeriodRow {
  return {
    month: day(row.month),
    status: row.status,
    version: row.version,
    confirmedById: row.confirmedById,
    confirmedAt: row.confirmedAt,
    closedById: row.closedById,
    closedAt: row.closedAt,
    reopenReason: row.reopenReason,
  };
}

@Injectable()
export class PrismaAccrualPeriodStore extends AccrualPeriodStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async productionDirections() {
    const rows = await this.txHost.tx.direction.findMany({
      where: { adwavePay: false },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    return rows.map(({ id }) => id);
  }

  async lock(month: string): Promise<PeriodRow> {
    const at = businessDateToUtc(month);
    await this.txHost.tx.$executeRaw`
      INSERT INTO accrual_periods (month, updated_at) VALUES (${at}::date, now())
      ON CONFLICT (month) DO NOTHING`;
    await this.txHost.tx.$queryRaw`
      SELECT 1 FROM accrual_periods WHERE month = ${at}::date FOR UPDATE`;
    return presentPeriod(
      await this.txHost.tx.accrualPeriod.findUniqueOrThrow({
        where: { month: at },
      }),
    );
  }

  async employeeNames(ids: readonly string[]) {
    const rows = await this.txHost.tx.employee.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row.fullName]));
  }

  async readiness(month: string): Promise<MonthReadiness> {
    const accrualMonth = businessDateToUtc(month);
    const [needsReview, basisNotConfirmed] = await Promise.all([
      this.txHost.tx.accrual.count({
        where: {
          accrualMonth,
          OR: [
            { status: 'NEEDS_REVIEW' },
            // Строку, к которой относилась поправка, сняли: куда её отнести, решает человек
            {
              kind: 'ADJUSTMENT',
              status: 'DRAFT',
              adjusts: { status: 'CANCELLED' },
            },
          ],
        },
      }),
      this.txHost.tx.accrual.count({
        where: {
          accrualMonth,
          kind: 'PROJECT_RATE',
          status: 'DRAFT',
          basisConfirmedAt: null,
        },
      }),
    ]);
    return { needsReview, basisNotConfirmed };
  }

  async approveDrafts(month: string, actorUserId: string, at: Date) {
    const rows = await this.txHost.tx.$queryRaw<{ id: string }[]>`
      UPDATE accruals
      SET status = 'APPROVED', approved_by_id = ${actorUserId}::uuid, approved_at = ${at},
          version = version + 1, updated_at = now()
      WHERE accrual_month = ${businessDateToUtc(month)}::date AND status = 'DRAFT'
      RETURNING id`;
    return rows.map((row) => row.id);
  }

  async change(month: string, change: PeriodChange) {
    const data: Prisma.AccrualPeriodUncheckedUpdateInput =
      change.status === 'OPEN'
        ? {
            status: 'OPEN',
            reopenReason: change.reopenReason,
            confirmedById: null,
            confirmedAt: null,
          }
        : change;
    return presentPeriod(
      await this.txHost.tx.accrualPeriod.update({
        where: { month: businessDateToUtc(month) },
        data: { ...data, version: { increment: 1 } },
      }),
    );
  }
}
