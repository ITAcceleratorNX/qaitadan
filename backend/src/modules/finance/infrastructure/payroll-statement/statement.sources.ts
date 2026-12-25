import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { businessDateToUtc } from '../../../../platform/time/business-date';
import { StatementSources } from '../../application/payroll-statement/statement-sources';
import type { BreakdownDetails } from '../../domain/accruals/accrual-line';

@Injectable()
export class PrismaStatementSources extends StatementSources {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  activeRun(directionId: string, month: string) {
    return this.txHost.tx.payrollRun.findFirst({
      where: { directionId, month: businessDateToUtc(month), status: 'ACTIVE' },
      select: { id: true, versionNo: true, refreshedAt: true },
    });
  }

  async runLines(runId: string) {
    const rows = await this.txHost.tx.payrollRunLine.findMany({
      where: { runId },
      include: { employee: { select: { category: true } } },
      orderBy: { lineKey: 'asc' },
    });
    return {
      lines: rows.map((row) => ({
        key: row.lineKey,
        kind: row.kind,
        state: row.state,
        employeeId: row.employeeId,
        projectId: row.projectId,
        projectPeriodId: row.projectPeriodId,
        assignmentId: row.assignmentId,
        paymentTermId: row.paymentTermId,
        accrualId: row.accrualId,
        amount: row.amount?.toFixed(2) ?? null,
        gaps: row.gaps,
        details: row.details as unknown as BreakdownDetails,
      })),
      partners: new Set(
        rows
          .filter(({ employee }) => employee.category === 'FREELANCER')
          .map(({ employeeId }) => employeeId),
      ),
    };
  }

  async settledElsewhere(directionId: string, accrualIds: readonly string[]) {
    const rows = await this.txHost.tx.accrual.findMany({
      where: {
        id: { in: [...accrualIds] },
        statement: { directionId: { not: directionId } },
      },
      select: { id: true, statement: { select: { directionId: true } } },
    });
    return new Map(
      rows.flatMap(({ id, statement }) =>
        statement ? [[id, statement.directionId] as const] : [],
      ),
    );
  }

  async fixedAmounts(directionId: string, after: string) {
    const rows = await this.txHost.tx.payrollCarryover.findMany({
      where: {
        isAmountFixed: true,
        targetMonth: { gt: businessDateToUtc(after) },
        line: { statementVersion: { statement: { directionId } } },
      },
      select: { lineKey: true, amount: true },
    });
    return new Map(rows.map((row) => [row.lineKey, row.amount.toFixed(2)]));
  }

  async registry(accrualIds: readonly string[]) {
    const rows = await this.txHost.tx.accrual.findMany({
      where: { id: { in: [...accrualIds] } },
      select: { id: true, amountKzt: true, status: true },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        {
          amount: row.amountKzt?.toFixed(2) ?? null,
          isCancelled: row.status === 'CANCELLED',
        },
      ]),
    );
  }
}
