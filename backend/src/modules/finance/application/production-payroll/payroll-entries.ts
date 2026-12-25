import { Injectable } from '@nestjs/common';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import type { BusinessDate } from '../../../../platform/time/business-date';
import type {
  EntryLine,
  EntryPlan,
  StoredEntry,
} from '../../domain/production-payroll';
import { AccrualStore } from '../accrual-store';
import type { PayrollScope } from './payroll-month-sources';

/** Чтение реестра начислений для сравнения с расчётом. */
export abstract class PayrollEntryStore {
  /** Рассчитываемые строки месяца в пределах того, что считает `scope`; отменённые — тоже. */
  abstract stored(
    scope: PayrollScope,
    month: BusinessDate,
  ): Promise<StoredEntry[]>;
}

/**
 * Единственная запись расчёта в реестр начислений (ADR-36 п. 4). Ключ основания один и тот же
 * при любом повторе, поэтому вторая строка не появляется, а снятое и вернувшееся основание
 * получает прежний ID.
 */
@Injectable()
export class PayrollEntries {
  constructor(
    private readonly accruals: AccrualStore,
    private readonly audit: AuditWriter,
  ) {}

  /** Сначала снимаются лишние строки всех месяцев: комиссия переезжает вместе с событием. */
  async cancelStale(plans: readonly EntryPlan[]): Promise<void> {
    for (const { outcome, stored } of plans) {
      if (outcome !== 'STALE' || !stored) continue;
      await this.accruals.cancel(stored.id);
      await this.audit.record({
        action: 'STATUS_CHANGE',
        entityType: 'Accrual',
        entityId: stored.id,
        changes: { status: { from: stored.status, to: 'CANCELLED' } },
      });
    }
  }

  /** Создаёт и пересчитывает черновики; возвращает ID строки по ключу основания. */
  async save(
    plans: readonly EntryPlan[],
    actorUserId: string,
  ): Promise<ReadonlyMap<string, string>> {
    const ids = new Map<string, string>();
    for (const plan of plans) {
      const id = plan.line
        ? await this.write(plan, plan.line, actorUserId)
        : undefined;
      if (id) ids.set(plan.key, id);
    }
    return ids;
  }

  private async write(
    { outcome, stored, detailsChanged }: EntryPlan,
    line: EntryLine,
    actorUserId: string,
  ): Promise<string | undefined> {
    const changed = outcome === 'NEW' || outcome === 'CHANGED';
    if (!changed && !detailsChanged) return stored?.id;
    const row = {
      ...line.entry,
      employeeId: line.employeeId,
      projectId: line.projectId,
      projectPeriodId: line.projectPeriodId,
      assignmentId: line.assignmentId,
      paymentTermId: line.paymentTermId,
      taskAcceptanceId: line.taskAcceptanceId,
      segmentFrom: line.segmentFrom,
      unitNo: line.unitNo,
      actorUserId,
    };
    const before = stored && (await this.accruals.findById(stored.id));
    const after = before
      ? await this.accruals.recalculate(before.id, row, { keepBasis: !changed })
      : await this.accruals.create(row);
    if (changed)
      await this.audit.recordChange({
        entityType: 'Accrual',
        entityId: after.id,
        before,
        after,
      });
    return after.id;
  }
}
