import { Injectable } from '@nestjs/common';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { firstDayOfMonth } from '../../../platform/time/business-date';
import { inKzt } from '../domain/accruals/accrual-line';
import { pieceLines } from '../domain/accruals/piece-line';
import { AccrualRates } from './accrual-rates';
import { AccrualStore, type CalculatedAccrual } from './accrual-store';
import { StatementLocks } from './payroll-statement/statement-locks';
import { PayrollChanges } from './production-payroll/payroll-changes';

const RECALCULABLE = new Set(['DRAFT', 'NEEDS_REVIEW']);

/**
 * Сдельные строки за приёмку (ADR-29 D1). Порт для Work: вызывается в транзакции приёмки,
 * поэтому приёмка и строки фиксируются вместе. Нехватка данных — строка «Требует
 * уточнения», а не ошибка; откатить приёмку может только нарушение инварианта БД.
 */
@Injectable()
export class PieceAccruals {
  constructor(
    private readonly store: AccrualStore,
    private readonly rates: AccrualRates,
    private readonly audit: AuditWriter,
    private readonly changes: PayrollChanges,
    private readonly locks: StatementLocks,
  ) {}

  async onAccepted(acceptanceId: string, actorUserId: string): Promise<void> {
    const source = await this.store.pieceSource(acceptanceId);
    // Без проекта, без единицы или в проекте AdWave работа не сдельная: начислять нечего
    if (!source?.projectId || !source.workUnitId || source.adwavePay) return;
    // Принятый объём меняет и процент оплаты по выполнению, даже когда сдельной строки нет
    await this.changes.inProject({
      source: 'ACCEPTANCE',
      sourceId: acceptanceId,
      projectId: source.projectId,
      employeeId: source.employeeId,
    });
    const lines = pieceLines({
      acceptance: {
        id: source.acceptanceId,
        acceptedOn: source.acceptedOn,
        workUnitId: source.workUnitId,
        volume: source.volume,
        items: source.items,
      },
      term: source.term,
    });
    if (lines.length === 0) return;
    const fx = await this.rates.find(
      source.term?.currency ?? 'KZT',
      source.acceptedOn,
    );
    const month = firstDayOfMonth(source.acceptedOn);
    if ((await this.store.lockMonth(month)) !== 'OPEN')
      throw new DomainError('ACCRUAL_PERIOD_CLOSED');
    const { employeeId, projectId } = source;
    // Ведомость месяца уже утверждена: работа принята, а сумма станет расхождением (ADR-37 п. 5)
    if (
      await this.locks.isLocked(month, {
        employeeId,
        projectId,
        toSalary: false,
      })
    )
      return;
    for (const { line, unitNo } of lines)
      await this.save({
        ...inKzt(line, fx),
        employeeId: source.employeeId,
        projectId: source.projectId,
        projectPeriodId: source.projectPeriodId,
        assignmentId: source.assignmentId,
        paymentTermId: source.term?.id ?? null,
        taskAcceptanceId: source.acceptanceId,
        segmentFrom: null,
        unitNo,
        actorUserId,
      });
  }

  private async save(row: CalculatedAccrual) {
    const before = await this.store.findByKey(row.line.idempotencyKey);
    if (before && !RECALCULABLE.has(before.status)) return;
    const after = before
      ? await this.store.recalculate(before.id, row)
      : await this.store.create(row);
    await this.audit.recordChange({
      entityType: 'Accrual',
      entityId: after.id,
      before,
      after,
    });
  }
}
