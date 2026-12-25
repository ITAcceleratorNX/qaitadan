import { Injectable } from '@nestjs/common';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import type { BusinessDate } from '../../../platform/time/business-date';
import { ExchangeRateSnapshots } from '../../directory';
import { inKzt, type FxRate } from '../domain/accruals/accrual-line';
import { pieceLine } from '../domain/accruals/piece-line';
import { AccrualStore, type StoredAccrual } from './accrual-store';

const RECALCULABLE = new Set(['DRAFT', 'NEEDS_REVIEW']);

/**
 * Сдельная строка за приёмку (ADR-29 D1). Порт для Work: вызывается в транзакции приёмки,
 * поэтому приёмка и строка фиксируются вместе. Нехватка данных — строка «Требует
 * уточнения», а не ошибка; откатить приёмку может только нарушение инварианта БД.
 */
@Injectable()
export class PieceAccruals {
  constructor(
    private readonly store: AccrualStore,
    private readonly rates: ExchangeRateSnapshots,
    private readonly audit: AuditWriter,
  ) {}

  async onAccepted(
    acceptanceId: string,
    actorUserId: string,
  ): Promise<StoredAccrual | null> {
    const source = await this.store.pieceSource(acceptanceId);
    // Работа без проекта или единицы — не сдельная: начислять нечего
    if (!source?.projectId || !source.workUnitId) return null;
    const line = pieceLine({
      acceptance: {
        id: source.acceptanceId,
        acceptedOn: source.acceptedOn,
        workUnitId: source.workUnitId,
        volume: source.volume,
        items: source.items,
      },
      term: source.term,
    });
    if (!line) return null;
    const fx = await this.rate(line.currency, source.acceptedOn);
    if ((await this.store.lockMonth(line.accrualMonth)) !== 'OPEN')
      throw new DomainError('ACCRUAL_PERIOD_CLOSED');
    const before = await this.store.findByKey(line.idempotencyKey);
    if (before && !RECALCULABLE.has(before.status)) return before;
    const row = {
      ...inKzt(line, fx),
      employeeId: source.employeeId,
      projectId: source.projectId,
      projectPeriodId: source.projectPeriodId,
      assignmentId: source.assignmentId,
      paymentTermId: source.term?.id ?? null,
      taskAcceptanceId: source.acceptanceId,
      segmentFrom: null,
      actorUserId,
    };
    const after = before
      ? await this.store.recalculate(before.id, row)
      : await this.store.create(row);
    await this.audit.recordChange({
      entityType: 'Accrual',
      entityId: after.id,
      before,
      after,
    });
    return after;
  }

  /** Курс на дату приёмки; его нет — строка потребует уточнения (FX_RATE_MISSING). */
  private async rate(
    currency: string,
    on: BusinessDate,
  ): Promise<FxRate | null> {
    if (currency === 'KZT') return null;
    try {
      const rate = await this.rates.get(currency, on);
      return rate === null ? null : { rate, date: on };
    } catch (error) {
      if (
        error instanceof DomainError &&
        error.code === 'EXCHANGE_RATE_REQUIRED'
      )
        return null;
      throw error;
    }
  }
}
