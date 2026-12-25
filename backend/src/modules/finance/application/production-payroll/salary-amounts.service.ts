import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  P,
  type Permission,
} from '../../../../access/policy';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { DomainError } from '../../../../platform/errors/domain-error';
import {
  type BusinessDate,
  businessDateToUtc,
} from '../../../../platform/time/business-date';
import { AccrualStore } from '../accrual-store';
import { StatementLocks } from '../payroll-statement/statement-locks';
import { PayrollChanges } from './payroll-changes';

export interface SalaryAmountInput {
  /** Номер версии, которую видел пользователь; null — суммы ещё не было. */
  readonly expectedVersion: number | null;
  /** В тенге; null — отменить внесённую сумму. */
  readonly amount: string | null;
  readonly reason: string;
}

/**
 * Оклад за неполный месяц, когда правило направления — «Сумму вносит финансист» (ТЗ 3.2 §3).
 * Сумма относится к сотруднику и месяцу: у двух направлений она общая, как и сам оклад.
 */
@Injectable()
export class SalaryAmountsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly accruals: AccrualStore,
    private readonly changes: PayrollChanges,
    private readonly locks: StatementLocks,
    private readonly audit: AuditWriter,
  ) {}

  async view(access: AccessContext, employeeId: string, month: BusinessDate) {
    const employee = await this.employee(
      access,
      P.ACCRUAL_BASIS_READ,
      employeeId,
    );
    const versions = await this.versions(employeeId, month);
    return {
      employeeId,
      employeeName: employee.fullName,
      month,
      current: versions[0] ?? null,
      versions,
    };
  }

  async enter(
    access: AccessContext,
    employeeId: string,
    month: BusinessDate,
    { expectedVersion, amount, reason }: SalaryAmountInput,
  ) {
    await this.txHost.withTransaction(async () => {
      await this.employee(access, P.ACCRUAL_CALCULATE, employeeId);
      if ((await this.accruals.lockMonth(month)) !== 'OPEN')
        throw new DomainError('ACCRUAL_PERIOD_CLOSED');
      await this.locks.assertOpen(month, {
        employeeId,
        projectId: null,
        toSalary: true,
      });
      const [previous] = await this.versions(employeeId, month);
      if ((previous?.versionNo ?? null) !== expectedVersion)
        throw new DomainError('CONCURRENT_MODIFICATION');
      // Одновременную вторую запись отклонит UNIQUE (сотрудник, месяц, номер версии)
      const { id } = await this.txHost.tx.salaryMonthAmount.create({
        data: {
          employeeId,
          month: businessDateToUtc(month),
          versionNo: (expectedVersion ?? 0) + 1,
          amount,
          reason,
          createdById: access.userId,
        },
      });
      await this.audit.recordChange({
        entityType: 'SalaryMonthAmount',
        entityId: id,
        before: previous ? { month, amount: previous.amount } : null,
        after: { month, amount, employeeId },
        reason,
      });
      await this.changes.ofEmployee({
        source: 'SALARY_AMOUNT',
        sourceId: id,
        employeeId,
      });
    });
    return this.view(access, employeeId, month);
  }

  /** Сотрудник виден, если право действует хотя бы в одном его направлении Production. */
  private async employee(
    access: AccessContext,
    permission: Permission,
    id: string,
  ) {
    const employee = await this.txHost.tx.employee.findUnique({
      where: { id },
      select: {
        fullName: true,
        directions: {
          where: { direction: { adwavePay: false } },
          select: { directionId: true },
        },
      },
    });
    if (
      !employee?.directions.some(({ directionId }) =>
        access.allows(permission, directionId, {}),
      )
    )
      throw new DomainError('NOT_FOUND');
    return employee;
  }

  private async versions(employeeId: string, month: BusinessDate) {
    const rows = await this.txHost.tx.salaryMonthAmount.findMany({
      where: { employeeId, month: businessDateToUtc(month) },
      include: { createdBy: { select: { fullName: true } } },
      orderBy: { versionNo: 'desc' },
    });
    return rows.map((row) => ({
      versionNo: row.versionNo,
      amount: row.amount?.toFixed(2) ?? null,
      reason: row.reason,
      createdByName: row.createdBy.fullName,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
