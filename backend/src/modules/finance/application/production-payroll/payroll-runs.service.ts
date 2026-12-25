import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { DomainError } from '../../../../platform/errors/domain-error';
import {
  IdempotentRequests,
  requestFingerprint,
} from '../../../../platform/idempotency';
import { BusinessCalendar } from '../../../../platform/time/business-calendar';
import {
  addMonths,
  type BusinessDate,
  firstDayOfMonth,
} from '../../../../platform/time/business-date';
import { Clock } from '../../../../platform/time/clock';
import { ACCRUAL_FORMULA_VERSION } from '../../domain/accruals/accrual-line';
import {
  type EntryPlan,
  runCounts,
  runLines,
} from '../../domain/production-payroll';
import { FinanceMetrics } from '../finance-metrics';
import { payrollDirection, PayrollRulesQuery } from '../payroll-rules-query';
import { StatementWatch } from '../payroll-statement/statement-watch';
import { PayrollEntries } from './payroll-entries';
import {
  type MonthEvaluation,
  PayrollMonthEngine,
} from './payroll-month-engine';
import {
  type ActiveRun,
  PayrollRunStore,
  type RunTrigger,
} from './payroll-run-store';

/** Расчёт нескольких месяцев направления не укладывается в пять секунд по умолчанию. */
export const RUN_TRANSACTION = { timeout: 60_000, maxWait: 10_000 } as const;
/** Закрытые месяцы старше года с источниками не сверяются. */
const LOCKED_MONTHS_CHECKED = 12;

export interface PayrollRunRequest {
  readonly directionId: string;
  readonly month: BusinessDate;
  /** Версия, которую видел пользователь; null — расчёта ещё не было. */
  readonly expectedVersion: number | null;
  readonly idempotencyKey: string;
}

export interface RunJob {
  readonly directionId: string;
  readonly actorId: string;
  readonly trigger: RunTrigger;
  /** Месяц кнопки «Рассчитать»; без него обновляются уже рассчитанные месяцы. */
  readonly month?: BusinessDate;
  /** undefined — версию не сверяем. */
  readonly expectedVersion?: number | null;
}
export interface MonthRunResult {
  readonly runId: string;
  readonly plans: readonly EntryPlan[];
}

interface MonthWork {
  readonly month: BusinessDate;
  readonly locked: boolean;
  readonly active: ActiveRun | undefined;
}

/**
 * Запуски расчёта Production (ADR-36). Все открытые месяцы направления, у которых есть расчёт,
 * обновляются одной транзакцией: правка даты двигает сумму из месяца в месяц, и ни в какой
 * момент её нет дважды. Любая ошибка оставляет прежний результат целиком.
 */
@Injectable()
export class PayrollRunsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly requests: IdempotentRequests,
    private readonly runs: PayrollRunStore,
    private readonly engine: PayrollMonthEngine,
    private readonly entries: PayrollEntries,
    private readonly rules: PayrollRulesQuery,
    private readonly statements: StatementWatch,
    private readonly audit: AuditWriter,
    private readonly calendar: BusinessCalendar,
    private readonly clock: Clock,
    private readonly metrics: FinanceMetrics,
  ) {}

  /** «Рассчитать» и «Пересчитать». Повтор с тем же ключом возвращает тот же запуск. */
  async calculate(
    access: AccessContext,
    { idempotencyKey, ...request }: PayrollRunRequest,
  ): Promise<string> {
    const { directionId, expectedVersion } = request;
    await payrollDirection(
      this.txHost.tx,
      access,
      P.ACCRUAL_CALCULATE,
      directionId,
    );
    const month = firstDayOfMonth(request.month);
    const { runId } = await this.txHost.withTransaction(RUN_TRANSACTION, () =>
      this.requests.run(
        {
          actorId: access.userId,
          operation: 'payroll-run',
          key: idempotencyKey,
          // Направление и месяц — в теле: тот же ключ для другого месяца — конфликт
          body: { directionId, month, expectedVersion },
        },
        async () => {
          const results = await this.refresh({
            directionId,
            month,
            expectedVersion,
            actorId: access.userId,
            trigger: 'MANUAL',
          });
          const result = results.get(month);
          if (!result) throw new Error('Requested month is not calculated');
          return { runId: result.runId };
        },
      ),
    );
    this.metrics.productionPayroll('MANUAL', 'succeeded');
    return runId;
  }

  /** Вызывается внутри транзакции: права и повтор запроса проверяет вызывающий. */
  async refresh(
    job: RunJob,
  ): Promise<ReadonlyMap<BusinessDate, MonthRunResult>> {
    const { directionId } = job;
    await this.runs.lockDirection(directionId);
    // Читается до источников: правка, которая зафиксируется позже, останется в очереди
    const changes = await this.runs.pendingChanges(directionId);
    const months = await this.months(job, changes.length > 0);
    const work: (MonthWork & { readonly evaluation: MonthEvaluation })[] = [];
    for (const item of months)
      work.push({
        ...item,
        evaluation: await this.engine.evaluate({ directionId }, item.month),
      });
    const open = work.filter(({ locked }) => !locked);
    for (const { evaluation } of open)
      await this.entries.cancelStale(evaluation.plans);
    const results = new Map<BusinessDate, MonthRunResult>();
    for (const item of work)
      results.set(item.month, {
        runId: await this.record(job, item, item.evaluation),
        plans: item.evaluation.plans,
      });
    await this.runs.completeChanges(changes, this.clock.now());
    await this.statements.returnOutdated(directionId, job.actorId);
    return results;
  }

  /** Месяц запроса и рассчитанные ранее; закрытые — только когда изменился источник. */
  private async months(
    { directionId, month, expectedVersion }: RunJob,
    changed: boolean,
  ): Promise<MonthWork[]> {
    const active = new Map(
      (await this.runs.activeRuns(directionId)).map((run) => [run.month, run]),
    );
    const states = await this.runs.lockMonths(directionId, [
      ...new Set([...active.keys(), ...(month ? [month] : [])]),
    ]);
    const requested = month ? states.get(month) : 'OPEN';
    if (requested === 'STATEMENT')
      throw new DomainError('PAYROLL_STATEMENT_LOCKED');
    if (requested !== 'OPEN') throw new DomainError('ACCRUAL_PERIOD_CLOSED');
    if (month && expectedVersion !== undefined) {
      const currentVersion = active.get(month)?.versionNo ?? null;
      if (currentVersion !== expectedVersion)
        throw new DomainError('PAYROLL_RUN_OUTDATED', { currentVersion });
    }
    const oldest = addMonths(
      firstDayOfMonth(this.calendar.today()),
      -LOCKED_MONTHS_CHECKED,
    );
    return [...states]
      .map(([key, state]) => ({
        month: key,
        locked: state !== 'OPEN',
        active: active.get(key),
      }))
      .filter((item) => !item.locked || (changed && item.month >= oldest));
  }

  private async record(
    { directionId, trigger, actorId }: RunJob,
    { month, locked, active }: MonthWork,
    { lines, plans, approvedAdjustments }: MonthEvaluation,
  ): Promise<string> {
    const ids = locked
      ? new Map<string, string>()
      : await this.entries.save(plans, actorId);
    const result = runLines(lines, plans, {
      locked,
      approved: approvedAdjustments,
    });
    const hashed = result.map(({ accrualId, ...line }) => ({
      ...line,
      hash: requestFingerprint(line),
      accrualId: accrualId ?? ids.get(line.key) ?? null,
    }));
    const resultHash = requestFingerprint([
      ACCRUAL_FORMULA_VERSION,
      ...hashed.map(({ key, hash }) => [key, hash]),
    ]);
    const at = this.clock.now();
    if (active?.resultHash === resultHash) {
      await this.runs.confirm(active.id, at);
      return active.id;
    }
    const versionNo = (active?.versionNo ?? 0) + 1;
    const { versionId } = await this.rules.forMonth(directionId, month);
    const id = await this.runs.replace(active?.id ?? null, {
      directionId,
      month,
      versionNo,
      trigger,
      rulesVersionId: versionId,
      resultHash,
      ...runCounts(result),
      actorId,
      at,
      lines: hashed,
    });
    await this.audit.record({
      action: 'CREATE',
      entityType: 'PayrollRun',
      entityId: id,
      changes: {
        month: { from: null, to: month },
        versionNo: { from: active?.versionNo ?? null, to: versionNo },
        trigger: { from: null, to: trigger },
      },
    });
    return id;
  }
}
