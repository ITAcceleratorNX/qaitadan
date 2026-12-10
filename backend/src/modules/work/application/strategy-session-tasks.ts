import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { Clock } from '../../../platform/time/clock';
import { EmployeeAccountHook } from '../../directory';
import {
  ProjectWorkFacade,
  StrategySessionHook,
  type StrategySessionRecord,
} from '../../projects';
import {
  StrategyTaskStore,
  type StrategyTaskState,
} from './strategy-task.store';

/**
 * Системная задача стратсессии (ADR-28 D8). Пункт проекта — источник правды, задача
 * повторяет его в задачнике организатора:
 *
 * | Пункт | Задача |
 * |---|---|
 * | Требуется | Поставлена организатору |
 * | Назначена | В работе |
 * | Событие отменено | Снова поставлена: организатор ищет новую дату |
 * | Проведена | Версия без объёма и приёмка организатором |
 *
 * Новый организатор получает ту же задачу. Организатор без карточки сотрудника получает
 * задачу, когда карточку свяжут с его учётной записью или вернут из архива. Руками не меняют
 * (`TASK_SYSTEM_MANAGED`).
 */
@Injectable()
export class StrategySessionTasks implements OnModuleInit {
  constructor(
    private readonly hook: StrategySessionHook,
    private readonly store: StrategyTaskStore,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
    private readonly accounts: EmployeeAccountHook,
    private readonly projects: ProjectWorkFacade,
  ) {}
  onModuleInit() {
    this.hook.register((before, after) => this.sync(after));
    this.accounts.register((userId) => this.ownerLinked(userId));
  }
  /** У организатора появилась карточка: его пункты получают задачи в своём состоянии. */
  async ownerLinked(userId: string) {
    for (const session of await this.projects.strategySessionsOwnedBy(userId))
      await this.sync(session);
  }
  async sync(session: StrategySessionRecord) {
    const owner = session.ownerUserId;
    const employee = await this.store.employeeOf(owner);
    let task = await this.store.find(session.projectId);
    if (!task) {
      if (!employee) return;
      task = await this.store.create(session.projectId, owner, employee);
      await this.record(null, task);
    } else if (
      employee &&
      task.status !== 'ACCEPTED' &&
      (task.assignerUserId !== owner || task.assigneeEmployeeId !== employee)
    )
      task = await this.step(task, (t) =>
        this.store.reassign(t, owner, employee, owner),
      );
    if (session.status !== 'REQUIRED' && task.status === 'ASSIGNED')
      task = await this.step(task, (t) =>
        this.store.move(t, 'IN_PROGRESS', owner),
      );
    // Отмена события: задача ждёт новой даты (переход разрешён только этому типу)
    if (session.status === 'REQUIRED' && task.status === 'IN_PROGRESS')
      task = await this.step(task, (t) =>
        this.store.move(t, 'ASSIGNED', owner),
      );
    if (session.status === 'HELD' && task.status === 'IN_PROGRESS')
      await this.step(task, (t) =>
        this.store.complete(
          t,
          session.heldById ?? owner,
          session.heldAt ?? this.clock.now(),
        ),
      );
  }
  private async step(
    before: StrategyTaskState,
    run: (task: StrategyTaskState) => Promise<StrategyTaskState>,
  ) {
    const after = await run(before);
    await this.record(before, after);
    return after;
  }
  private record(before: StrategyTaskState | null, after: StrategyTaskState) {
    const snapshot = (t: StrategyTaskState) => ({
      type: 'STRATEGY_SESSION',
      status: t.status,
      assignerUserId: t.assignerUserId,
      assigneeEmployeeId: t.assigneeEmployeeId,
    });
    return this.audit.recordChange({
      entityType: 'Task',
      entityId: after.id,
      before: before && snapshot(before),
      after: snapshot(after),
    });
  }
}
