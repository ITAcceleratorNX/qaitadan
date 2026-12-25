import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  businessDateToUtc,
  utcToBusinessDate as day,
} from '../../../../platform/time/business-date';
import {
  type CorrectionCandidate,
  CorrectionStore,
  type NewCorrection,
} from '../../application/payroll-statement/correction-store';
import type { StatementVersionRef } from '../../application/payroll-statement/statement-registry';
import type { Discrepancy } from '../../domain/payroll-statement';

@Injectable()
export class PrismaCorrectionStore extends CorrectionStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async approvedLines(version: StatementVersionRef) {
    const rows = await this.txHost.tx.payrollStatementLine.findMany({
      where: { ...version, section: { in: ['CURRENT', 'INCOMING'] } },
      select: {
        lineKey: true,
        kind: true,
        section: true,
        employeeId: true,
        projectId: true,
        projectPeriodId: true,
        assignmentId: true,
        accrualId: true,
        workMonth: true,
        amount: true,
      },
    });
    return rows.map(({ lineKey, workMonth, amount, ...row }) => ({
      ...row,
      key: lineKey,
      workMonth: day(workMonth),
      amount: amount?.toFixed(2) ?? null,
    }));
  }

  async divergences(runId: string) {
    const rows = await this.txHost.tx.payrollRunLine.findMany({
      where: { runId, diverges: true },
      select: { lineKey: true, calculatedAmount: true },
    });
    return new Map(
      rows.map(({ lineKey, calculatedAmount }) => [
        lineKey,
        {
          diverges: true,
          calculatedAmount: calculatedAmount?.toFixed(2) ?? null,
        },
      ]),
    );
  }

  async corrected(statementId: string) {
    const rows = await this.txHost.tx.payrollStatementCorrection.groupBy({
      by: ['lineKey'],
      // Снятая поправка ничего не исправляет
      where: { statementId, accrual: { status: { not: 'CANCELLED' } } },
      _sum: { amount: true },
    });
    return new Map(
      rows.map(({ lineKey, _sum }) => [
        lineKey,
        _sum.amount?.toFixed(2) ?? '0.00',
      ]),
    );
  }

  async lockedMonths(directionId: string, after: string) {
    const later = { gt: businessDateToUtc(after) };
    const [statements, periods] = await Promise.all([
      this.txHost.tx.payrollStatement.findMany({
        where: {
          directionId,
          month: later,
          status: { in: ['APPROVED', 'CLOSED'] },
        },
        select: { month: true },
      }),
      this.txHost.tx.accrualPeriod.findMany({
        where: { month: later, status: { not: 'OPEN' } },
        select: { month: true },
      }),
    ]);
    return new Set([...statements, ...periods].map(({ month }) => day(month)));
  }

  async candidates(rows: readonly Discrepancy[]) {
    const known = rows.flatMap((row) =>
      row.difference === null ? [] : [{ ...row, difference: row.difference }],
    );
    if (!known.length) return new Map<string, CorrectionCandidate[]>();
    const found = await this.txHost.tx.accrual.findMany({
      where: {
        kind: 'ADJUSTMENT',
        status: { not: 'CANCELLED' },
        correction: null,
        OR: known.map(({ employeeId, projectId, workMonth, difference }) => ({
          employeeId,
          projectId,
          amountKzt: difference,
          accrualMonth: { gt: businessDateToUtc(workMonth) },
        })),
      },
      orderBy: [{ accrualMonth: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    return new Map(
      known.map((row) => [
        row.key,
        found
          .filter(
            (accrual) =>
              accrual.employeeId === row.employeeId &&
              accrual.projectId === row.projectId &&
              accrual.amountKzt?.toFixed(2) === row.difference &&
              day(accrual.accrualMonth) > row.workMonth,
          )
          .map(({ id, accrualMonth, comment }) => ({
            id,
            month: day(accrualMonth),
            amount: row.difference,
            reason: comment ?? '',
          })),
      ]),
    );
  }

  async add({ key, actorId, at, ...correction }: NewCorrection) {
    await this.txHost.tx.payrollStatementCorrection.create({
      data: {
        ...correction,
        lineKey: key,
        createdById: actorId,
        createdAt: at,
      },
    });
  }
}
