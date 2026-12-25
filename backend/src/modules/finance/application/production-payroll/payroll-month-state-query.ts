import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import {
  type BusinessDate,
  businessDateToUtc,
} from '../../../../platform/time/business-date';
import { isLocked } from '../../domain/payroll-statement';
import { freshnessOf } from '../adwave-payroll-refresh-query';
import { payrollDirection } from '../payroll-rules-query';
import { activeRun, presentRun } from './payroll-runs-query';

const CHANGES_SHOWN = 20;

/** Состояние месяца для экрана (ТЗ 3.2 §7): версия, её актуальность и ожидающие правки. */
@Injectable()
export class PayrollMonthStateQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  async view(access: AccessContext, directionId: string, month: BusinessDate) {
    const db = this.txHost.tx;
    await payrollDirection(db, access, P.ACCRUAL_READ, directionId);
    const [run, period, statement, waiting] = await Promise.all([
      activeRun(db, directionId, month),
      db.accrualPeriod.findUnique({
        where: { month: businessDateToUtc(month) },
        select: { status: true },
      }),
      db.payrollStatement.findUnique({
        where: {
          directionId_month: { directionId, month: businessDateToUtc(month) },
        },
        select: { status: true },
      }),
      db.payrollChange.findMany({
        where: { directionId, handledAt: null },
        select: { errorCode: true, nextAttemptAt: true },
        orderBy: { nextAttemptAt: 'asc' },
      }),
    ]);
    const periodStatus = period?.status ?? 'OPEN';
    // Месяц закрывает и прежнее подтверждение по компании, и утверждённая ведомость направления
    const isMonthOpen =
      periodStatus === 'OPEN' && !(statement && isLocked(statement.status));
    const failed = waiting.find(({ errorCode }) => errorCode !== null);
    // Новая правка после сбоя уже запускает следующую попытку
    const isFailed = waiting.length > 0 && waiting.every((c) => c.errorCode);
    return {
      directionId,
      month,
      state: freshnessOf({
        hasRun: run !== null,
        stale: false,
        locked: !isMonthOpen,
        jobState: isFailed ? 'FAILED' : waiting.length ? 'PENDING' : null,
      }),
      periodStatus,
      statementStatus: statement?.status ?? null,
      isMonthOpen,
      run: run && presentRun(run),
      pendingChanges: waiting.length,
      errorCode: failed?.errorCode ?? null,
      nextAttemptAt: failed?.nextAttemptAt.toISOString() ?? null,
      canCalculate: access.allows(P.ACCRUAL_CALCULATE, directionId, {}),
      canAdjust: access.allows(P.ACCRUAL_ADJUST, directionId, {}),
      changes: access.allows(P.ACCRUAL_BASIS_READ, directionId, {})
        ? await this.changes(directionId)
        : [],
    };
  }

  private async changes(directionId: string) {
    const rows = await this.txHost.tx.payrollChange.findMany({
      where: { directionId },
      include: {
        project: { select: { name: true } },
        employee: { select: { fullName: true } },
        actor: { select: { fullName: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: CHANGES_SHOWN,
    });
    return rows.map((row) => ({
      id: row.id,
      source: row.source,
      projectId: row.projectId,
      projectName: row.project?.name ?? null,
      employeeId: row.employeeId,
      employeeName: row.employee?.fullName ?? null,
      actorName: row.actor.fullName,
      createdAt: row.createdAt.toISOString(),
      handledAt: row.handledAt?.toISOString() ?? null,
    }));
  }
}
