import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { RequestContext } from '../../../platform/context/request-context';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { Clock } from '../../../platform/time/clock';
import { AdwavePayrollChanges } from './adwave-payroll-changes';
import {
  AdwavePayrollService,
  REFRESH_KEY_PREFIX,
} from './adwave-payroll.service';
import { AdwaveStatementService } from './adwave-statement.service';
import { FinanceMetrics } from './finance-metrics';

const DRAIN_MS = 2_000;
interface RefreshJob {
  readonly id: string;
  readonly directionId: string;
  readonly actorId: string;
  readonly month: Date;
  readonly requestedRevision: number;
}

/** Смена даты и правки, прошедшие мимо очереди (например, прямо в базе). */
const SWEEP_MS = 5 * 60_000;
const RETRY_MS = 30_000;
const MAX_RETRY_MS = 60 * 60_000;

/**
 * Фоновое обновление открытых месяцев AdWave (ТЗ 2.5 §3). Задание пишет транзакция правки;
 * здесь расчёт 2.2 выполняется по последним данным, черновик ведомости получает следующую
 * версию. Всё — одной транзакцией: при сбое остаётся прежний результат с отметкой
 * «Нужен пересчёт» и причиной. Ключ запуска — задание и редакция: повтор не задваивает.
 */
@Injectable()
export class AdwavePayrollRefresher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdwavePayrollRefresher.name);
  private readonly timers: ReturnType<typeof setInterval>[] = [];
  private draining = false;
  private sweeping = false;

  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly changes: AdwavePayrollChanges,
    private readonly payroll: AdwavePayrollService,
    private readonly statements: AdwaveStatementService,
    private readonly metrics: FinanceMetrics,
    private readonly clock: Clock,
    private readonly cls: ClsService,
    private readonly context: RequestContext,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const sweep = () => void this.sweep().catch(this.report);
    setTimeout(sweep, 5_000).unref();
    this.timers.push(
      setInterval(() => void this.drain().catch(this.report), DRAIN_MS),
      setInterval(sweep, SWEEP_MS),
    );
    for (const timer of this.timers) timer.unref();
  }

  onModuleDestroy() {
    for (const timer of this.timers) clearInterval(timer);
  }

  private readonly report = (error: unknown) => {
    this.logger.error({ err: error }, 'Обновление расчёта AdWave прервано');
  };

  /** Ожидающие задания и неудачные, для которых наступило время повтора. */
  async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      const jobs = await this.cls.run(() =>
        this.txHost.tx.adwavePayrollRefresh.findMany({
          where: {
            OR: [
              { state: 'PENDING' },
              { state: 'FAILED', nextAttemptAt: { lte: this.clock.now() } },
            ],
          },
          orderBy: [{ requestedAt: 'asc' }, { month: 'asc' }],
          select: { directionId: true },
        }),
      );
      for (const id of new Set(jobs.map((j) => j.directionId)))
        await this.process(id);
    } finally {
      this.draining = false;
    }
  }

  /** Наступила дата старта проекта или правка не попала в очередь: сверка с данными. */
  async sweep() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const directions = await this.cls.run(() => this.changes.directions());
      for (const { id } of directions)
        await this.cls.run(() =>
          this.txHost.withTransaction(() =>
            this.changes.detect(id, { type: 'DATE' }, null),
          ),
        );
    } finally {
      this.sweeping = false;
    }
  }

  /** «Повторить»: сразу, с тем же ключом операции. */
  async retry(
    access: AccessContext,
    request: { month: BusinessDate; directionId?: string },
  ) {
    const directionId = await this.payroll.direction(
      access,
      P.ACCRUAL_CALCULATE,
      request.directionId,
    );
    const job = await this.txHost.tx.adwavePayrollRefresh.findUnique({
      where: {
        directionId_month: {
          directionId,
          month: businessDateToUtc(firstDayOfMonth(request.month)),
        },
      },
      select: { state: true },
    });
    if (job && (job.state === 'FAILED' || job.state === 'PENDING'))
      await this.process(directionId);
  }

  /**
   * Все ожидающие месяцы направления — одной транзакцией: период проекта лежит в нескольких
   * месяцах, и его сумма не должна складываться из разных версий данных.
   */
  private async process(directionId: string) {
    const started = new Map<string, number>();
    try {
      await this.cls.run(() =>
        this.txHost.withTransaction(async () => {
          await this.changes.lock(directionId);
          // Под блокировкой: более новая правка уже видна, параллельный обработчик — тоже
          const jobs = await this.txHost.tx.adwavePayrollRefresh.findMany({
            where: { directionId, state: { in: ['PENDING', 'FAILED'] } },
            orderBy: { month: 'asc' },
          });
          for (const job of jobs) started.set(job.id, job.requestedRevision);
          const locked = await this.changes.lockedMonths(directionId);
          for (const job of jobs) await this.refresh(job, locked);
        }),
      );
      this.metrics.payrollRefreshed('succeeded');
    } catch (error) {
      this.metrics.payrollRefreshed('failed');
      this.logger.error(
        { err: error, directionId },
        'Не удалось обновить расчёт AdWave',
      );
      for (const [id, revision] of started)
        await this.cls.run(() => this.fail(id, revision, error));
    }
  }

  private async refresh(job: RefreshJob, locked: ReadonlySet<BusinessDate>) {
    const { id, directionId, actorId } = job;
    this.context.setActor(actorId);
    const month = utcToBusinessDate(job.month);
    const finish = (state: 'LOCKED' | 'WAITING') =>
      this.txHost.tx.adwavePayrollRefresh.update({
        where: { id },
        data: { state, errorCode: null, nextAttemptAt: null },
      });
    if (locked.has(month)) {
      await finish('LOCKED');
      return;
    }
    const runId = await this.payroll.refresh({
      directionId,
      month,
      actorId,
      idempotencyKey: `${REFRESH_KEY_PREFIX}${id}:${String(job.requestedRevision)}`,
    });
    if (runId) await this.statements.refreshDraft(directionId, month, actorId);
    else await finish('WAITING');
  }

  /** Сбой: незавершённая запись откатилась, причина и время повтора — в задании. */
  private async fail(id: string, revision: number, error: unknown) {
    const db = this.txHost.tx;
    const job = await db.adwavePayrollRefresh.findUnique({
      where: { id },
      select: { attempts: true },
    });
    const attempts = (job?.attempts ?? 0) + 1;
    const delay = Math.min(
      RETRY_MS * 2 ** Math.min(attempts - 1, 10),
      MAX_RETRY_MS,
    );
    await db.adwavePayrollRefresh.updateMany({
      // Новая правка во время сбоя ставит задание заново: её не перезаписываем
      where: {
        id,
        requestedRevision: revision,
        state: { in: ['PENDING', 'FAILED'] },
      },
      data: {
        state: 'FAILED',
        errorCode:
          error instanceof DomainError ? error.code : 'ADWAVE_REFRESH_FAILED',
        attempts,
        nextAttemptAt: new Date(this.clock.now().getTime() + delay),
      },
    });
  }
}
