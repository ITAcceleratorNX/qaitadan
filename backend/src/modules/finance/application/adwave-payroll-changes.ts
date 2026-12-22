import { Injectable, Logger } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { RequestContext } from '../../../platform/context/request-context';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import {
  addMonths,
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { Clock } from '../../../platform/time/clock';
import {
  calculateMonthRun,
  RECONCILIATION_RULES,
  type MonthRun,
  type PayRules,
} from '../domain/adwave-payroll';
import { AdwavePayrollInputs, resultHash } from './adwave-payroll-snapshot';
import {
  AdwavePayrollStaleness,
  monthsBetween,
} from './adwave-payroll-staleness';

/** Что изменилось: вид правки для журнала причин и объяснения на экране. */
export const CHANGE_SOURCES = {
  PROJECT: 'данные проекта',
  TEAM: 'команда проекта',
  PERIOD: 'период или условия проекта',
  QUALITY: 'оценка качества',
  RATE: 'ставка назначения',
  TERMS: 'условия сотрудника',
  SCHEME: 'шаблон условий',
  CALENDAR: 'производственный календарь',
  ADJUSTMENT: 'поправка или штраф',
  OPENING_BALANCE: 'входящий остаток',
  CARRYOVER: 'перенос закрытого месяца',
  DATE: 'наступила дата или восстановлена пропущенная правка',
} as const;
export type ChangeSourceType = keyof typeof CHANGE_SOURCES;

export interface ChangeSource {
  readonly type: ChangeSourceType;
  readonly id?: string;
  readonly projectId?: string;
  readonly versionBefore?: number;
  readonly versionAfter?: number;
}

export interface ActiveRun {
  readonly id: string;
  readonly month: Date;
  readonly calculatedOn: Date;
  readonly rules: unknown;
  readonly resultHash: string | null;
  readonly actorId: string;
  readonly staleAt: Date | null;
}

export interface Evaluation {
  readonly calculatedOn: BusinessDate;
  readonly rules: PayRules;
  /** null — данные не дают посчитать месяц: причину сообщит обработчик */
  readonly run: MonthRun | null;
  readonly hash: string | null;
}

const RUN_SELECT = {
  id: true,
  month: true,
  calculatedOn: true,
  rules: true,
  resultHash: true,
  actorId: true,
  staleAt: true,
} as const;
const day = utcToBusinessDate;

/**
 * Влияет ли правка на расчёт AdWave (ТЗ 2.5 §2–3). Вызывается в транзакции правки, после
 * записи: открытый месяц считается по новым данным той же функцией 2.2, и если результат
 * другой, черновик помечается устаревшим, ведомость снимается с проверки, а задание на
 * обновление и причина пишутся вместе с правкой. Утверждённые и закрытые месяцы не
 * меняются: расхождение показывает ведомость (AdwaveDiscrepancies).
 */
@Injectable()
export class AdwavePayrollChanges {
  private readonly logger = new Logger(AdwavePayrollChanges.name);

  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly inputs: AdwavePayrollInputs,
    private readonly staleness: AdwavePayrollStaleness,
    private readonly calendar: BusinessCalendar,
    private readonly clock: Clock,
    private readonly context: RequestContext,
  ) {}

  /**
   * Очередь направления: правки, расчёт и решения по ведомости идут по одному. Кто первым
   * зафиксировал — того и результат: либо утверждение увидит правку, либо правка — решение.
   */
  async lock(directionId: string) {
    await this.txHost.tx
      .$queryRaw`SELECT 1 FROM directions WHERE id = ${directionId}::uuid FOR NO KEY UPDATE`;
  }

  activeRuns(directionId: string, months?: readonly BusinessDate[]) {
    return this.txHost.tx.adwavePayrollRun.findMany({
      where: {
        directionId,
        status: { not: 'SUPERSEDED' },
        ...(months ? { month: { in: months.map(businessDateToUtc) } } : {}),
      },
      select: RUN_SELECT,
      orderBy: { month: 'asc' },
    });
  }

  /** Результат месяца по текущим данным: правила — действующего запуска. */
  async evaluate(
    directionId: string,
    month: BusinessDate,
    active: Pick<ActiveRun, 'calculatedOn' | 'rules'> | null,
    on?: BusinessDate,
  ): Promise<Evaluation> {
    const today = this.calendar.today();
    const last = active ? day(active.calculatedOn) : today;
    const calculatedOn = on ?? (last > today ? last : today);
    const rules = {
      ...RECONCILIATION_RULES,
      ...(active?.rules as Partial<PayRules> | undefined),
    };
    const input = await this.inputs.input(
      directionId,
      month,
      calculatedOn,
      rules,
    );
    try {
      const run = calculateMonthRun(input);
      return { calculatedOn, rules, run, hash: resultHash(run) };
    } catch (error) {
      // Правка сохраняется: невозможность расчёта покажет состояние обновления
      this.logger.warn(
        { err: error, directionId, month },
        'Месяц AdWave не удалось посчитать по новым данным',
      );
      return { calculatedOn, rules, run: null, hash: null };
    }
  }

  /** Утверждённые, закрытые и подтверждённые месяцы: их результат не переписывается. */
  async lockedMonths(directionId: string) {
    const db = this.txHost.tx;
    const [statements, periods] = await Promise.all([
      db.adwavePayrollStatement.findMany({
        where: { directionId, status: { in: ['APPROVED', 'CLOSED'] } },
        select: { month: true },
      }),
      db.accrualPeriod.findMany({
        where: { status: { not: 'OPEN' } },
        select: { month: true },
      }),
    ]);
    return new Set([...statements, ...periods].map((r) => day(r.month)));
  }

  /** Сравнить открытые месяцы с сохранённым результатом; изменённые — на обновление. */
  async detect(
    directionId: string,
    source: ChangeSource,
    actorId: string | null = this.context.actorUserId ?? null,
  ): Promise<BusinessDate[]> {
    await this.lock(directionId);
    const db = this.txHost.tx;
    const [runs, jobs, locked, awaited] = await Promise.all([
      this.activeRuns(directionId),
      db.adwavePayrollRefresh.findMany({ where: { directionId } }),
      this.lockedMonths(directionId),
      this.awaitedMonths(source.projectId),
    ]);
    const active = new Map(runs.map((r) => [day(r.month), r]));
    const months = [...new Set([...active.keys(), ...awaited])]
      .filter((m) => !locked.has(m))
      .sort();
    const changed: BusinessDate[] = [];
    for (const month of months) {
      const run = active.get(month) ?? null;
      const author = actorId ?? run?.actorId;
      if (!author) continue;
      const job = jobs.find((j) => day(j.month) === month) ?? null;
      const { hash } = await this.evaluate(directionId, month, run);
      const pending =
        job && ['WAITING', 'PENDING', 'FAILED'].includes(job.state);
      const known = pending ? job.targetHash : (run?.resultHash ?? null);
      if (hash !== null && hash === known) continue;
      // Фоновая проверка не трогает месяцы, которые не считаются, и запуски без хэша —
      // кроме уже отмеченных «Нужен пересчёт» до появления очереди
      const legacyStale = !pending && Boolean(run?.staleAt);
      if (
        source.type === 'DATE' &&
        (hash === null || (known === null && !legacyStale))
      )
        continue;
      await this.request(directionId, month, source, {
        hash,
        waiting: !run,
        actorId,
        author,
        job,
      });
      if (run)
        await this.staleness.markStale(
          directionId,
          [month],
          CHANGE_SOURCES[source.type],
          author,
        );
      changed.push(month);
    }
    return changed;
  }

  /** Правка общих данных (календарь): все направления AdWave по очереди. */
  async detectAll(source: ChangeSource) {
    for (const direction of await this.directions())
      await this.detect(direction.id, source);
  }

  directions() {
    return this.txHost.tx.direction.findMany({
      where: { adwavePay: true },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
  }

  /** Расчёт записан: задание месяца выполнено, причины связаны с запуском. */
  async complete(
    directionId: string,
    month: BusinessDate,
    runId: string,
    hash: string,
    affectedEmployees: number | null,
  ) {
    const db = this.txHost.tx;
    const job = await db.adwavePayrollRefresh.findUnique({
      where: {
        directionId_month: { directionId, month: businessDateToUtc(month) },
      },
    });
    if (!job) return;
    await db.adwavePayrollChange.updateMany({
      where: { refreshId: job.id, runId: null },
      data: { runId },
    });
    await db.adwavePayrollRefresh.update({
      where: { id: job.id },
      data: {
        state: 'SUCCEEDED',
        processedRevision: job.requestedRevision,
        targetHash: hash,
        runId,
        affectedEmployees,
        errorCode: null,
        attempts: 0,
        nextAttemptAt: null,
        succeededAt: this.clock.now(),
      },
    });
  }

  /**
   * Прошлый и текущий месяцы периодов проекта: расчёта за них ещё может не быть, тогда
   * сохраняется признак изменения. Первое формирование возьмёт последние данные.
   */
  private async awaitedMonths(projectId?: string) {
    if (!projectId) return [];
    const current = firstDayOfMonth(this.calendar.today());
    const from = addMonths(current, -1);
    const rows = await this.txHost.tx.projectPeriod.findMany({
      where: {
        projectId,
        startsOn: { lt: businessDateToUtc(addMonths(current, 1)) },
        endsOn: { gte: businessDateToUtc(from) },
      },
      select: { startsOn: true, endsOn: true },
    });
    return rows
      .flatMap((p) => monthsBetween(day(p.startsOn), day(p.endsOn)))
      .filter((m) => m === from || m === current);
  }

  private async request(
    directionId: string,
    month: BusinessDate,
    source: ChangeSource,
    data: {
      hash: string | null;
      waiting: boolean;
      actorId: string | null;
      author: string;
      job: { id: string; requestedRevision: number } | null;
    },
  ) {
    const db = this.txHost.tx;
    const now = this.clock.now();
    const revision = (data.job?.requestedRevision ?? 0) + 1;
    const fields = {
      state: data.waiting ? ('WAITING' as const) : ('PENDING' as const),
      requestedRevision: revision,
      targetHash: data.hash,
      actorId: data.author,
      requestedAt: now,
      attempts: 0,
      nextAttemptAt: null,
      errorCode: null,
    };
    const job = data.job
      ? await db.adwavePayrollRefresh.update({
          where: { id: data.job.id },
          data: fields,
        })
      : await db.adwavePayrollRefresh.create({
          data: { ...fields, directionId, month: businessDateToUtc(month) },
        });
    await db.adwavePayrollChange.create({
      data: {
        refreshId: job.id,
        revision,
        sourceType: source.type,
        sourceId: source.id ?? null,
        projectId: source.projectId ?? null,
        versionBefore: source.versionBefore ?? null,
        versionAfter: source.versionAfter ?? null,
        actorId: data.actorId,
        createdAt: now,
      },
    });
  }
}
