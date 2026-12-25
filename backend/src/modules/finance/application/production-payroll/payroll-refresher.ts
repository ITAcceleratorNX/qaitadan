import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { RequestContext } from '../../../../platform/context/request-context';
import { DomainError } from '../../../../platform/errors/domain-error';
import { Clock } from '../../../../platform/time/clock';
import { FinanceMetrics } from '../finance-metrics';
import { PayrollRunsService, RUN_TRANSACTION } from './payroll-runs.service';

const DRAIN_MS = 2_000;
/** Курсы, карточка сотрудника и правки мимо очереди: месяц сверяется с данными целиком. */
const SWEEP_MS = 5 * 60_000;
const RETRY_MS = 30_000;
const MAX_RETRY_MS = 60 * 60_000;

/**
 * Автоматическое обновление расчётов Production (ТЗ 3.2 §6, ADR-36 п. 9). Все накопившиеся
 * правки направления обрабатывает один запуск. При сбое остаётся прежний результат, а в очереди
 * — код причины и время повтора; новая правка запускает расчёт сразу.
 */
@Injectable()
export class PayrollRefresher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PayrollRefresher.name);
  private readonly timers: ReturnType<typeof setInterval>[] = [];
  private working = false;

  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly runs: PayrollRunsService,
    private readonly metrics: FinanceMetrics,
    private readonly clock: Clock,
    private readonly cls: ClsService,
    private readonly context: RequestContext,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timers.push(
      setInterval(() => void this.drain().catch(this.report), DRAIN_MS),
      setInterval(() => void this.sweep().catch(this.report), SWEEP_MS),
    );
    for (const timer of this.timers) timer.unref();
  }

  onModuleDestroy() {
    for (const timer of this.timers) clearInterval(timer);
  }

  private readonly report = (error: unknown) => {
    this.logger.error({ err: error }, 'Обновление расчёта Production прервано');
  };

  /** Направления, где есть новая правка или наступило время повтора. */
  drain(): Promise<void> {
    return this.exclusively(() =>
      this.txHost.tx.payrollChange.findMany({
        where: { handledAt: null, nextAttemptAt: { lte: this.clock.now() } },
        select: { directionId: true, actorId: true },
        distinct: ['directionId'],
        orderBy: [{ directionId: 'asc' }, { createdAt: 'desc' }],
      }),
    );
  }

  /** Все рассчитанные месяцы: от имени того, кто считал последним. */
  sweep(): Promise<void> {
    return this.exclusively(() =>
      this.txHost.tx.payrollRun.findMany({
        where: { status: 'ACTIVE' },
        select: { directionId: true, actorId: true },
        distinct: ['directionId'],
        orderBy: [{ directionId: 'asc' }, { createdAt: 'desc' }],
      }),
    );
  }

  private async exclusively(
    find: () => Promise<{ directionId: string; actorId: string }[]>,
  ): Promise<void> {
    if (this.working) return;
    this.working = true;
    try {
      for (const { directionId, actorId } of await this.cls.run(find))
        await this.process(directionId, actorId);
    } finally {
      this.working = false;
    }
  }

  private async process(directionId: string, actorId: string): Promise<void> {
    const startedAt = this.clock.now();
    try {
      await this.cls.run(() => {
        this.context.setActor(actorId);
        return this.txHost.withTransaction(RUN_TRANSACTION, () =>
          this.runs.refresh({ directionId, actorId, trigger: 'AUTO' }),
        );
      });
      this.metrics.productionPayroll('AUTO', 'succeeded');
    } catch (error) {
      this.metrics.productionPayroll('AUTO', 'failed');
      this.logger.error(
        { err: error, directionId },
        'Не удалось обновить расчёт Production',
      );
      await this.cls.run(() => this.fail(directionId, startedAt, error));
    }
  }

  /** Транзакция расчёта откатилась; причина и время повтора пишутся отдельно. */
  private async fail(
    directionId: string,
    startedAt: Date,
    error: unknown,
  ): Promise<void> {
    const db = this.txHost.tx;
    // Правка, пришедшая во время сбоя, ждать не должна: у неё своё время
    const where = {
      directionId,
      handledAt: null,
      createdAt: { lte: startedAt },
    };
    const { _max } = await db.payrollChange.aggregate({
      where,
      _max: { attempts: true },
    });
    const attempts = (_max.attempts ?? 0) + 1;
    const delay = Math.min(
      RETRY_MS * 2 ** Math.min(attempts - 1, 10),
      MAX_RETRY_MS,
    );
    await db.payrollChange.updateMany({
      where,
      data: {
        attempts,
        nextAttemptAt: new Date(this.clock.now().getTime() + delay),
        errorCode:
          error instanceof DomainError ? error.code : 'PAYROLL_REFRESH_FAILED',
      },
    });
  }
}
