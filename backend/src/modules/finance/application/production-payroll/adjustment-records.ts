import { Injectable } from '@nestjs/common';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { DomainError } from '../../../../platform/errors/domain-error';
import type { BusinessDate } from '../../../../platform/time/business-date';
import { AccrualStore, type StoredAccrual } from '../accrual-store';
import {
  type AccrualTarget,
  StatementLocks,
} from '../payroll-statement/statement-locks';
import { PayrollChanges } from './payroll-changes';

/** Общее для любой поправки: открыт ли её месяц и что записать после неё. */
@Injectable()
export class AdjustmentRecords {
  constructor(
    private readonly accruals: AccrualStore,
    private readonly locks: StatementLocks,
    private readonly changes: PayrollChanges,
    private readonly audit: AuditWriter,
  ) {}

  /** Блокирует месяц до конца транзакции: идущий расчёт и подтверждение ждут поправку. */
  async assertOpen(month: BusinessDate, target: AccrualTarget): Promise<void> {
    if ((await this.accruals.lockMonth(month)) !== 'OPEN')
      throw new DomainError('ACCRUAL_PERIOD_CLOSED');
    await this.locks.assertOpen(month, target);
  }

  /** Журнал и очередь пересчёта: расчёт учтёт поправку сам. */
  async changed(
    before: StoredAccrual | null,
    after: StoredAccrual & { readonly adjustsAccrualId?: string | null },
    reason: string,
    projectId: string | undefined,
  ): Promise<void> {
    await this.audit.recordChange({
      entityType: 'Accrual',
      entityId: after.id,
      before,
      after,
      reason,
    });
    const change = {
      source: 'ADJUSTMENT',
      sourceId: after.id,
      employeeId: after.employeeId,
    } as const;
    await (projectId
      ? this.changes.inProject({ ...change, projectId })
      : this.changes.ofEmployee(change));
  }
}
