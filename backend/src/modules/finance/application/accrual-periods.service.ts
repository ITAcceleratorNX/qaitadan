import { Injectable } from '@nestjs/common';
import { Transactional, TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import { Clock } from '../../../platform/time/clock';
import { lastDayOfMonth } from '../domain/accruals/work-calendar';
import {
  type EntryOutcome,
  type EntryPlan,
  planSummary,
} from '../domain/production-payroll';
import { AccrualPeriodStore, type PeriodRow } from './accrual-period-store';
import { FinanceMetrics } from './finance-metrics';
import { StatementLocks } from './payroll-statement/statement-locks';
import { PayrollEntries } from './production-payroll/payroll-entries';
import { PayrollMonthEngine } from './production-payroll/payroll-month-engine';
import { PayrollRunStore } from './production-payroll/payroll-run-store';
import {
  PayrollRunsService,
  RUN_TRANSACTION,
} from './production-payroll/payroll-runs.service';

/** Строка предпросмотра: расчёт и сохранённая строка с тем же ключом. */
export interface MonthCalculationItem {
  readonly outcome: EntryOutcome;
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
  readonly summary: ReturnType<typeof planSummary>;
  readonly items: readonly MonthCalculationItem[];
}

function present(
  { key, outcome, line, stored }: EntryPlan,
  names: ReadonlyMap<string, string>,
): MonthCalculationItem {
  const source = line ?? stored;
  const entry = line?.entry.line;
  return {
    outcome,
    idempotencyKey: key,
    kind: source?.kind ?? '',
    employeeId: source?.employeeId ?? null,
    employeeName: names.get(source?.employeeId ?? '') ?? null,
    projectId: source?.projectId ?? null,
    projectPeriodId: source?.projectPeriodId ?? null,
    assignmentId: source?.assignmentId ?? null,
    status: entry?.status ?? null,
    amount: entry?.amount ?? null,
    currency: entry?.currency ?? null,
    blockerCode: entry?.blockerCode ?? null,
    blockers: entry?.breakdown.blockers ?? [],
    factor: entry?.factor ?? null,
    workingDays: entry?.workingDays ?? null,
    monthWorkingDays: entry?.monthWorkingDays ?? null,
    storedId: stored?.id ?? null,
    storedStatus: stored?.status ?? null,
    storedAmount: stored?.amount ?? null,
  };
}

/** Оклад человека из двух направлений считают оба запуска, строка у него одна. */
const withoutRepeats = (plans: readonly EntryPlan[]): EntryPlan[] => {
  const seen = new Set<string>();
  return plans.filter(({ key }) => !seen.has(key) && seen.add(key));
};

/**
 * Расчётный месяц компании (ADR-29 D4–D5): предпросмотр без записи, расчёт, подтверждение,
 * возврат в работу и закрытие. Считает его тот же движок, что и месяц направления Production
 * (ADR-36 п. 4), отдельно добавляются оклады остальных сотрудников. Расчёт и подтверждение
 * берут строку месяца FOR UPDATE, приёмки — FOR SHARE.
 */
@Injectable()
export class AccrualPeriodsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly periods: AccrualPeriodStore,
    private readonly runs: PayrollRunsService,
    private readonly runStore: PayrollRunStore,
    private readonly engine: PayrollMonthEngine,
    private readonly entries: PayrollEntries,
    private readonly locks: StatementLocks,
    private readonly audit: AuditWriter,
    private readonly calendar: BusinessCalendar,
    private readonly clock: Clock,
    private readonly metrics: FinanceMetrics,
  ) {}

  @Transactional()
  async preview(month: string): Promise<MonthCalculation> {
    const plans: EntryPlan[] = [];
    for (const directionId of await this.openDirections(month))
      plans.push(...(await this.engine.evaluate({ directionId }, month)).plans);
    const others = await this.engine.evaluate('OUTSIDE', month);
    return this.view(month, withoutRepeats([...plans, ...others.plans]));
  }

  async calculate(
    access: AccessContext,
    month: string,
  ): Promise<MonthCalculation> {
    const result = await this.txHost.withTransaction(RUN_TRANSACTION, () =>
      this.write(access, month),
    );
    this.metrics.monthCalculated();
    return result;
  }

  private async write(access: AccessContext, month: string) {
    const actorId = access.userId;
    const plans: EntryPlan[] = [];
    // Сразу все: иначе этот расчёт и запуск одного направления ждали бы друг друга
    for (const directionId of await this.periods.productionDirections())
      await this.runStore.lockDirection(directionId);
    for (const directionId of await this.openDirections(month)) {
      const results = await this.runs.refresh({
        directionId,
        month,
        actorId,
        trigger: 'MANUAL',
      });
      plans.push(...(results.get(month)?.plans ?? []));
    }
    // Направлений может не быть, поэтому открыт ли месяц, проверяется и здесь
    if ((await this.periods.lock(month)).status !== 'OPEN')
      throw new DomainError('ACCRUAL_PERIOD_CLOSED');
    const others = await this.engine.evaluate('OUTSIDE', month);
    await this.entries.cancelStale(others.plans);
    await this.entries.save(others.plans, actorId);
    return this.view(month, withoutRepeats([...plans, ...others.plans]));
  }

  /** Месяц с утверждённой ведомостью направления расчёт компании не трогает. */
  private async openDirections(month: string): Promise<string[]> {
    const open: string[] = [];
    for (const directionId of await this.periods.productionDirections())
      if (!(await this.locks.isMonthLocked(directionId, month)))
        open.push(directionId);
    return open;
  }

  private async view(
    month: string,
    plans: readonly EntryPlan[],
  ): Promise<MonthCalculation> {
    const names = await this.periods.employeeNames(
      plans.flatMap(({ line, stored }) => (line ?? stored)?.employeeId ?? []),
    );
    return {
      month,
      summary: planSummary(plans),
      items: plans.map((plan) => present(plan, names)),
    };
  }

  /** Подтверждение: месяц закончился, блокеров нет; черновики утверждаются вместе с ним. */
  @Transactional()
  async confirm(access: AccessContext, month: string, version: number) {
    const period = await this.claim(month, version, 'OPEN');
    await this.locks.assertNoStatements(month);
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
