import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import { Clock } from '../../../platform/time/clock';
import { inKzt } from '../domain/accruals/accrual-line';
import { calculateMonth } from '../domain/accruals/month-calculation';
import {
  previewMonth,
  previewSummary,
  type PreviewItem,
} from '../domain/accruals/month-preview';
import { lastDayOfMonth } from '../domain/accruals/work-calendar';
import { AccrualPeriodStore, type PeriodRow } from './accrual-period-store';
import { AccrualStore } from './accrual-store';
import { FinanceMetrics } from './finance-metrics';

/** Строка предпросмотра: расчёт и сохранённая строка с тем же ключом. */
export interface MonthCalculationItem {
  readonly outcome: PreviewItem['outcome'];
  readonly idempotencyKey: string;
  readonly kind: string;
  readonly employeeId: string | null;
  readonly employeeName: string | null;
  readonly projectId: string | null;
  readonly projectPeriodId: string | null;
  readonly assignmentId: string | null;
  readonly status: string | null;
  readonly amount: string | null;
  readonly currency: string | null;
  readonly blockerCode: string | null;
  readonly blockers: readonly string[];
  readonly factor: string | null;
  readonly workingDays: number | null;
  readonly monthWorkingDays: number | null;
  readonly storedId: string | null;
  readonly storedStatus: string | null;
  readonly storedAmount: string | null;
}

/** Результат предпросмотра и расчёта: сводка и каждая строка. */
export interface MonthCalculation {
  readonly month: string;
  readonly summary: ReturnType<typeof previewSummary>;
  readonly items: readonly MonthCalculationItem[];
}

function present(
  month: string,
  items: PreviewItem[],
  names: ReadonlyMap<string, string>,
): MonthCalculation {
  return {
    month,
    summary: previewSummary(items),
    items: items.map(({ outcome, idempotencyKey, calculated, stored }) => {
      const line = calculated?.line;
      return {
        outcome,
        idempotencyKey,
        kind: line?.kind ?? stored?.kind ?? '',
        employeeId: calculated?.employeeId ?? stored?.employeeId ?? null,
        employeeName:
          names.get(calculated?.employeeId ?? stored?.employeeId ?? '') ?? null,
        projectId: calculated?.projectId ?? null,
        projectPeriodId: calculated?.projectPeriodId ?? null,
        assignmentId: calculated?.assignmentId ?? null,
        status: line?.status ?? null,
        amount: line?.amount ?? null,
        currency: line?.currency ?? null,
        blockerCode: line?.blockerCode ?? null,
        blockers: line?.breakdown.blockers ?? [],
        factor: line?.factor ?? null,
        workingDays: line?.workingDays ?? null,
        monthWorkingDays: line?.monthWorkingDays ?? null,
        storedId: stored?.id ?? null,
        storedStatus: stored?.status ?? null,
        storedAmount: stored?.amount ?? null,
      };
    }),
  };
}

/**
 * Расчётный месяц (ADR-29 D4–D5): предпросмотр без записи, идемпотентный расчёт окладов и
 * проектных ставок, подтверждение, возврат в работу и закрытие. Расчёт и подтверждение
 * берут строку месяца FOR UPDATE, приёмки — FOR SHARE.
 */
@Injectable()
export class AccrualPeriodsService {
  constructor(
    private readonly periods: AccrualPeriodStore,
    private readonly accruals: AccrualStore,
    private readonly audit: AuditWriter,
    private readonly calendar: BusinessCalendar,
    private readonly clock: Clock,
    private readonly metrics: FinanceMetrics,
  ) {}

  @Transactional()
  async preview(month: string): Promise<MonthCalculation> {
    const items = previewMonth(
      calculateMonth(await this.periods.sources(month)),
      await this.periods.monthLines(month),
    );
    return present(month, items, await this.periods.employeeNames(items));
  }

  async calculate(
    access: AccessContext,
    month: string,
  ): Promise<MonthCalculation> {
    const result = await this.write(access, month);
    this.metrics.monthCalculated();
    return result;
  }

  @Transactional()
  private async write(access: AccessContext, month: string) {
    const period = await this.periods.lock(month);
    if (period.status !== 'OPEN')
      throw new DomainError('ACCRUAL_PERIOD_CLOSED');
    const items = previewMonth(
      calculateMonth(await this.periods.sources(month)),
      await this.periods.monthLines(month),
    );
    for (const item of items) await this.apply(access, item);
    return present(month, items, await this.periods.employeeNames(items));
  }

  private async apply(access: AccessContext, item: PreviewItem) {
    const { stored, calculated } = item;
    if (item.outcome === 'STALE' && stored) {
      await this.periods.cancel(stored.id);
      await this.audit.record({
        action: 'STATUS_CHANGE',
        entityType: 'Accrual',
        entityId: stored.id,
        changes: { status: { from: stored.status, to: 'CANCELLED' } },
      });
      return;
    }
    if (!calculated || (item.outcome !== 'NEW' && item.outcome !== 'CHANGED'))
      return;
    // Курс для окладов и ставок в валюте не утверждён: такая строка требует уточнения
    const row = {
      ...inKzt(calculated.line, null),
      employeeId: calculated.employeeId,
      projectId: calculated.projectId,
      projectPeriodId: calculated.projectPeriodId,
      assignmentId: calculated.assignmentId,
      paymentTermId: calculated.paymentTermId,
      taskAcceptanceId: null,
      segmentFrom: calculated.segmentFrom,
      unitNo: null,
      actorUserId: access.userId,
    };
    const before = stored
      ? await this.accruals.findByKey(stored.idempotencyKey)
      : null;
    const after = before
      ? await this.accruals.recalculate(before.id, row)
      : await this.accruals.create(row);
    await this.audit.recordChange({
      entityType: 'Accrual',
      entityId: after.id,
      before,
      after,
    });
  }

  /** Подтверждение: месяц закончился, блокеров нет; черновики утверждаются вместе с ним. */
  @Transactional()
  async confirm(access: AccessContext, month: string, version: number) {
    const period = await this.claim(month, version, 'OPEN');
    if (this.calendar.today() <= lastDayOfMonth(month))
      throw new DomainError('ACCRUAL_PERIOD_NOT_ENDED');
    const readiness = await this.periods.readiness(month);
    if (readiness.needsReview > 0)
      throw new DomainError('ACCRUAL_PERIOD_HAS_BLOCKERS', { ...readiness });
    if (readiness.basisNotConfirmed > 0)
      throw new DomainError('ACCRUAL_BASIS_NOT_CONFIRMED', { ...readiness });
    const at = this.clock.now();
    const approved = await this.periods.approveDrafts(month, access.userId, at);
    for (const id of approved)
      await this.audit.record({
        action: 'STATUS_CHANGE',
        entityType: 'Accrual',
        entityId: id,
        changes: { status: { from: 'DRAFT', to: 'APPROVED' } },
      });
    return this.change(period, {
      status: 'CONFIRMED',
      confirmedById: access.userId,
      confirmedAt: at,
    });
  }

  /** Возврат в работу до закрытия; утверждённые строки остаются, исправление — корректировкой. */
  @Transactional()
  async reopen(month: string, version: number, reason: string) {
    const period = await this.claim(month, version, 'CONFIRMED');
    return this.change(
      period,
      { status: 'OPEN', reopenReason: reason },
      reason,
    );
  }

  @Transactional()
  async close(access: AccessContext, month: string, version: number) {
    const period = await this.claim(month, version, 'CONFIRMED');
    return this.change(period, {
      status: 'CLOSED',
      closedById: access.userId,
      closedAt: this.clock.now(),
    });
  }

  private async claim(
    month: string,
    version: number,
    expected: PeriodRow['status'],
  ) {
    const period = await this.periods.lock(month);
    if (period.version !== version)
      throw new DomainError('CONCURRENT_MODIFICATION');
    if (period.status !== expected)
      throw new DomainError('ACCRUAL_PERIOD_STATUS_INVALID');
    return period;
  }

  private async change(
    before: PeriodRow,
    change: Parameters<AccrualPeriodStore['change']>[1],
    reason?: string,
  ) {
    const after = await this.periods.change(before.month, change);
    await this.audit.recordChange({
      entityType: 'AccrualPeriod',
      entityId: before.month,
      before,
      after,
      reason,
    });
    return after;
  }
}
