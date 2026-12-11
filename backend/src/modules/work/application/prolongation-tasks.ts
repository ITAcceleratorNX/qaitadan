import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { Clock } from '../../../platform/time/clock';
import {
  addDays,
  businessDayStart,
  toBusinessDate,
} from '../../../platform/time/business-date';
import {
  ProjectWorkFacade,
  ProlongationHook,
  type ProlongationState,
} from '../../projects';
import {
  ProlongationTaskStore,
  type ProlongationTaskState,
} from './prolongation-task.store';
import { StrategyTaskStore } from './strategy-task.store';

/** Проверка раз в час: сутки не пропустит, а пропущенные запуски догоняет сама выборка. */
const SWEEP_MS = 60 * 60 * 1000;
const OPEN = new Set(['ASSIGNED', 'IN_PROGRESS', 'REWORK']);

/**
 * Автозадача «Подготовить отчёт и созвон» (ТЗ «Пролонгация и аналитика» §4.1).
 *
 * | Период | Задача |
 * |---|---|
 * | За 5 календарных дней до даты пролонгации, итога нет | Поставлена ответственному, срок — конец дня даты |
 * | Ответственный или дата изменились | Та же задача: новый исполнитель или срок |
 * | Отчёт готов или назначен созвон | В работе |
 * | Итог записан | Закрыта (версия без объёма и приёмка), новых задач нет |
 * | Нет ответственного или учётной записи у него | Задачи нет, реестр показывает блокер |
 *
 * Одна задача на период: уникальный индекс uq_tasks_prolongation_report и блокировка
 * проекта. Фоновая проверка выбирает все периоды, у которых дата «за 5 дней» уже наступила,
 * поэтому перезапуск сервиса или пропущенный день ничего не теряют.
 */
@Injectable()
export class ProlongationTasks implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProlongationTasks.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(
    private readonly hook: ProlongationHook,
    private readonly projects: ProjectWorkFacade,
    private readonly store: ProlongationTaskStore,
    private readonly tasks: StrategyTaskStore,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly cls: ClsService,
  ) {}
  onModuleInit() {
    this.hook.register((periodId) => this.sync(periodId));
    if (process.env.NODE_ENV !== 'test') {
      const run = () => void this.sweep().catch(() => undefined);
      setTimeout(run, 5_000).unref();
      this.timer = setInterval(run, SWEEP_MS);
      this.timer.unref();
    }
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Фоновая проверка: каждый период — в своей транзакции, ошибка одного не мешает другим. */
  async sweep() {
    if (this.running) return 0;
    this.running = true;
    let processed = 0;
    try {
      const today = this.today();
      const ids = await this.cls.run(() =>
        this.projects.prolongationCandidates(today),
      );
      for (const periodId of ids) {
        try {
          await this.cls.run(() =>
            this.txHost.withTransaction(async () => {
              if (await this.projects.lockProlongationPeriod(periodId))
                await this.sync(periodId);
            }),
          );
          processed += 1;
        } catch (error) {
          this.logger.error(
            { periodId, err: error },
            'Prolongation task sync failed',
          );
        }
      }
    } finally {
      this.running = false;
    }
    return processed;
  }

  /** Привести задачу и событие созвона к состоянию периода. Вызов — под блокировкой проекта. */
  async sync(periodId: string) {
    const today = this.today();
    const state = await this.projects.prolongationState(periodId, today);
    if (!state) return;
    let task = await this.store.find(periodId);
    const open = isOpenProject(state.projectStatus);
    if (state.result !== 'PENDING') {
      if (task && OPEN.has(task.status)) await this.close(task, state);
      return;
    }
    if (!open) return;
    const owner =
      state.owner?.userId && !state.blocker
        ? { userId: state.owner.userId, employeeId: state.owner.employeeId }
        : null;
    const dueAt = endOfDay(state.dueOn);
    if (!task) {
      if (state.taskFrom > today || !owner) return;
      task = await this.store.create({
        periodId,
        projectId: state.projectId,
        projectName: state.projectName,
        ownerUserId: owner.userId,
        ownerEmployeeId: owner.employeeId,
        dueAt,
      });
      await this.record(null, task);
    } else if (OPEN.has(task.status)) {
      task = await this.follow(task, owner, dueAt);
    }
    const started = !!(state.notes?.reportReady || state.notes?.callAt);
    if (started && task.status === 'ASSIGNED')
      await this.step(task, async (t) => ({
        ...(await this.tasks.move(t, 'IN_PROGRESS', t.assignerUserId)),
        dueAt: t.dueAt,
      }));
    await this.syncCall(state, owner?.userId ?? task.assignerUserId);
  }

  /** Открытая задача следует за периодом: новый ответственный и новый срок. */
  private async follow(
    current: ProlongationTaskState,
    owner: { userId: string; employeeId: string } | null,
    dueAt: Date,
  ) {
    let task = current;
    if (owner && task.assigneeEmployeeId !== owner.employeeId)
      task = await this.step(task, async (t) => ({
        ...(await this.tasks.reassign(
          t,
          owner.userId,
          owner.employeeId,
          owner.userId,
        )),
        dueAt: t.dueAt,
      }));
    if (task.dueAt?.getTime() !== dueAt.getTime())
      task = await this.step(task, (t) =>
        this.store.setDue(t, dueAt, t.assignerUserId),
      );
    return task;
  }

  private async syncCall(state: ProlongationState, actorId: string) {
    const notes = state.notes;
    if (!notes?.callAt) return;
    const callAt = notes.callAt;
    const eventId = notes.callEventId;
    if (!eventId) {
      const id = await this.store.createCallEvent({
        projectId: state.projectId,
        clientId: state.clientId,
        projectName: state.projectName,
        ownerUserId: actorId,
        startsAt: callAt,
      });
      await this.projects.attachProlongationCall(state.periodId, id);
      await this.audit.recordChange({
        entityType: 'Event',
        entityId: id,
        before: null,
        after: { type: 'REPORT_CALL', startsAt: callAt.toISOString() },
      });
      return;
    }
    const moved = await this.store.moveCallEvent(eventId, callAt, actorId);
    if (moved)
      await this.audit.recordChange({
        entityType: 'Event',
        entityId: eventId,
        before: { startsAt: moved.before.toISOString() },
        after: { startsAt: moved.after.toISOString() },
      });
  }

  /** Итог записан: задача закрыта от имени постановщика, объём — ноль. */
  private async close(task: ProlongationTaskState, state: ProlongationState) {
    let current = task;
    if (current.status !== 'IN_PROGRESS')
      current = await this.step(current, async (t) => ({
        ...(await this.tasks.move(t, 'IN_PROGRESS', t.assignerUserId)),
        dueAt: t.dueAt,
      }));
    await this.step(current, async (t) => ({
      ...(await this.tasks.complete(
        t,
        t.assignerUserId,
        state.decidedAt ?? this.clock.now(),
        state.result === 'EXTENDED'
          ? 'Итог пролонгации: продлён'
          : 'Итог пролонгации: не продлён',
      )),
      dueAt: t.dueAt,
    }));
  }

  private today() {
    return toBusinessDate(this.clock.now());
  }
  private async step(
    before: ProlongationTaskState,
    run: (task: ProlongationTaskState) => Promise<ProlongationTaskState>,
  ) {
    const after = await run(before);
    await this.record(before, after);
    return after;
  }
  private record(
    before: ProlongationTaskState | null,
    after: ProlongationTaskState,
  ) {
    const snapshot = (t: ProlongationTaskState) => ({
      type: 'PROLONGATION_REPORT',
      status: t.status,
      assignerUserId: t.assignerUserId,
      assigneeEmployeeId: t.assigneeEmployeeId,
      dueAt: t.dueAt?.toISOString() ?? null,
    });
    return this.audit.recordChange({
      entityType: 'Task',
      entityId: after.id,
      before: before && snapshot(before),
      after: snapshot(after),
    });
  }
}

function isOpenProject(status: string) {
  return status !== 'COMPLETED' && status !== 'TERMINATED';
}

/** Срок — до конца даты пролонгации в Asia/Almaty. */
function endOfDay(date: string) {
  return new Date(businessDayStart(addDays(date, 1)).getTime() - 60_000);
}
