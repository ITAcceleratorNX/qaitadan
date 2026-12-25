import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { businessDateToUtc } from '../../../../platform/time/business-date';
import { PayrollEntryStore } from '../../application/production-payroll/payroll-entries';
import type { PayrollScope } from '../../application/production-payroll/payroll-month-sources';
import type { StoredEntry } from '../../domain/production-payroll';
import { salaryDirections } from './payroll-month.sources';

/** Строки, которые создаёт расчёт: премии и поправки вносит человек. */
const PROJECT_KINDS = ['PROJECT_RATE', 'PER_UNIT', 'COMMISSION'] as const;

function scopeOf(scope: PayrollScope): Prisma.AccrualWhereInput {
  const salary: Prisma.AccrualWhereInput = {
    kind: 'SALARY',
    employee: { directions: salaryDirections(scope) },
  };
  if (scope === 'OUTSIDE') return salary;
  return {
    OR: [
      salary,
      {
        kind: { in: [...PROJECT_KINDS] },
        project: {
          direction: { adwavePay: false },
          directionId: scope === 'ALL' ? undefined : scope.directionId,
        },
      },
    ],
  };
}

@Injectable()
export class PrismaPayrollEntryStore extends PayrollEntryStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async stored(scope: PayrollScope, month: string): Promise<StoredEntry[]> {
    const rows = await this.txHost.tx.accrual.findMany({
      where: {
        AND: [{ accrualMonth: businessDateToUtc(month) }, scopeOf(scope)],
      },
      select: {
        id: true,
        idempotencyKey: true,
        kind: true,
        status: true,
        employeeId: true,
        projectId: true,
        projectPeriodId: true,
        assignmentId: true,
        paymentTermId: true,
        amount: true,
        amountKzt: true,
        blockerCode: true,
        breakdown: true,
      },
      orderBy: { idempotencyKey: 'asc' },
    });
    return rows.map((row) => ({
      ...row,
      amount: row.amount?.toFixed(2) ?? null,
      amountKzt: row.amountKzt?.toFixed(2) ?? null,
    }));
  }
}
