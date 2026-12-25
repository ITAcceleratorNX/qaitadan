import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  businessDateToUtc,
  utcToBusinessDate as day,
} from '../../../../platform/time/business-date';
import {
  type MonthLock,
  type NewRun,
  PayrollRunStore,
} from '../../application/production-payroll/payroll-run-store';
import { ACCRUAL_FORMULA_VERSION } from '../../domain/accruals/accrual-line';

@Injectable()
export class PrismaPayrollRunStore extends PayrollRunStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async lockDirection(directionId: string) {
    const key = `payroll:${directionId}`;
    await this.txHost.tx.$queryRaw`
      SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  async pendingChanges(directionId: string) {
    const rows = await this.txHost.tx.payrollChange.findMany({
      where: { directionId, handledAt: null },
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  async completeChanges(ids: readonly string[], at: Date) {
    if (!ids.length) return;
    await this.txHost.tx.payrollChange.updateMany({
      where: { id: { in: [...ids] } },
      data: { handledAt: at, errorCode: null },
    });
  }

  async activeRuns(directionId: string) {
    const rows = await this.txHost.tx.payrollRun.findMany({
      where: { directionId, status: 'ACTIVE' },
      select: { id: true, month: true, versionNo: true, resultHash: true },
      orderBy: { month: 'asc' },
    });
    return rows.map((row) => ({ ...row, month: day(row.month) }));
  }

  async lockMonths(directionId: string, months: readonly string[]) {
    const days = [...months].sort().map(businessDateToUtc);
    if (!days.length) return new Map<string, MonthLock>();
    await this.txHost.tx.accrualPeriod.createMany({
      data: days.map((month) => ({ month })),
      skipDuplicates: true,
    });
    const rows = await this.txHost.tx.$queryRaw<
      { month: Date; isOpen: boolean }[]
    >`
      SELECT month, status = 'OPEN' AS "isOpen" FROM accrual_periods
      WHERE month = ANY(${days}::date[]) ORDER BY month FOR UPDATE`;
    const statements = await this.txHost.tx.payrollStatement.findMany({
      where: {
        directionId,
        month: { in: days },
        status: { in: ['APPROVED', 'CLOSED'] },
      },
      select: { month: true },
    });
    const approved = new Set(statements.map(({ month }) => day(month)));
    return new Map(
      rows.map(({ month, isOpen }): [string, MonthLock] => {
        const key = day(month);
        if (!isOpen) return [key, 'PERIOD'];
        return [key, approved.has(key) ? 'STATEMENT' : 'OPEN'];
      }),
    );
  }

  async confirm(id: string, at: Date) {
    await this.txHost.tx.payrollRun.update({
      where: { id },
      data: { refreshedAt: at },
    });
  }

  async replace(previousId: string | null, { at, lines, ...run }: NewRun) {
    const db = this.txHost.tx;
    if (previousId)
      await db.payrollRun.update({
        where: { id: previousId },
        data: { status: 'SUPERSEDED', supersededAt: at },
      });
    const { id } = await db.payrollRun.create({
      data: {
        ...run,
        month: businessDateToUtc(run.month),
        formulaVersion: ACCRUAL_FORMULA_VERSION,
        createdAt: at,
        refreshedAt: at,
      },
      select: { id: true },
    });
    await db.payrollRunLine.createMany({
      data: lines.map(({ key, hash, gaps, details, ...line }) => ({
        ...line,
        runId: id,
        lineKey: key,
        lineHash: hash,
        gaps: [...gaps],
        details: JSON.parse(JSON.stringify(details)) as Prisma.InputJsonObject,
      })),
    });
    return id;
  }
}
