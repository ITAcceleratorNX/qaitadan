import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { WorkDirectory } from '../../directory';
import { ProjectWorkFacade } from '../../projects';
import { PieceAccruals } from '../../finance';
import {
  assertTaskDeletable,
  assertTaskTransition,
  assertTaskReason,
  submittedQuantity,
} from '../domain/task-policy';
import { businessDay } from './business-day';
import { assertTaskReviewer } from './task-reviewer';
import { assertOwnTask } from './task-executor';
import { assertTaskExecutor } from '../domain/task-assignment-policy';
import { TaskLocks } from './task-locks';
import { TaskShootService } from './task-shoot.service';
import { TaskRepository } from './task.repository';
import { TaskAudit } from './task-audit';
import { WorkMetrics } from './work-metrics';
import type {
  AcceptTask,
  SubmitTask,
  TaskRecord,
  TaskMutation,
} from './task.types';
@Injectable()
export class TaskActionsService {
  constructor(
    private readonly locks: TaskLocks,
    private readonly tasks: TaskRepository,
    private readonly directory: WorkDirectory,
    private readonly audit: TaskAudit,
    private readonly clock: Clock,
    private readonly metrics: WorkMetrics,
    private readonly projects: ProjectWorkFacade,
    private readonly shoots: TaskShootService,
    private readonly accruals: PieceAccruals,
  ) {}
  /** Исполнитель начинает работу или возвращается к ней после доработки. */
  start(access: AccessContext, id: string, version: number) {
    return this.locks.run(access, id, async (before) => {
      await assertOwnTask(this.directory, access, before);
      this.version(before, version);
      assertTaskTransition(before.status, 'IN_PROGRESS');
      return this.change(access, before, version, { status: 'IN_PROGRESS' });
    });
  }
  /**
   * Сдача новой версии результата (ADR-28 D3). Учитываемая работа требует действующего
   * назначения и начавшегося периода; количество не больше плана задачи (В1).
   */
  submit(access: AccessContext, id: string, cmd: SubmitTask) {
    return this.locks.run(access, id, async (before) => {
      await assertOwnTask(this.directory, access, before);
      this.version(before, cmd.version);
      return this.deliver(access, before, cmd, null);
    });
  }
  /**
   * Сдача за внешнего исполнителя без учётной записи (решение В5): версию вносит текущий
   * постановщик с основанием. Поставленную задачу он сначала переводит в работу —
   * исполнитель сам этого сделать не может. Принимает версию тот же постановщик.
   */
  submitOnBehalf(
    access: AccessContext,
    id: string,
    cmd: SubmitTask & { readonly onBehalfReason: string },
  ) {
    return this.locks.run(access, id, async (before) => {
      assertTaskReviewer(access, before);
      this.version(before, cmd.version);
      assertTaskReason(cmd.onBehalfReason);
      const executor = await this.directory.employee(
        access,
        before.assigneeEmployeeId,
        before.projectId,
      );
      if (executor.userId !== null)
        throw new DomainError('TASK_ON_BEHALF_FORBIDDEN');
      assertTaskExecutor(
        true,
        executor.active,
        executor.projectMember,
        executor.hadMembership,
      );
      let current = before;
      if (before.status === 'ASSIGNED') {
        assertTaskTransition(before.status, 'IN_PROGRESS');
        current = await this.change(access, before, cmd.version, {
          status: 'IN_PROGRESS',
        });
      }
      // Файлы загружает только сам исполнитель: за него сдают ссылками
      return this.deliver(
        access,
        current,
        { ...cmd, fileIds: [] },
        cmd.onBehalfReason,
      );
    });
  }
  /** Новая версия результата; `onBehalfReason` — если её вносит постановщик (В5). */
  private async deliver(
    access: AccessContext,
    current: TaskRecord,
    cmd: SubmitTask,
    onBehalfReason: string | null,
  ) {
    assertTaskTransition(current.status, 'ON_REVIEW');
    await this.assertCountable(access, current);
    const unit = await this.directory.unitRules(current.workUnitId);
    const quantity = submittedQuantity(
      {
        workUnitId: current.workUnitId,
        tracksDuration: unit.tracksDuration,
        plannedVolume: current.plannedVolume,
        counted: !!current.scopeItemId && !!current.workUnitId,
      },
      cmd,
    );
    await this.directory.assertQuantity(current.workUnitId, quantity);
    const at = this.clock.now();
    const after = await this.tasks.change(access, current.id, current.version, {
      status: 'ON_REVIEW',
      submittedAt: at,
    });
    const submission = await this.tasks.submit(
      after,
      access.userId,
      { ...cmd, onBehalfReason: onBehalfReason ?? undefined },
      quantity,
      at,
    );
    await this.tasks.recordStatus(
      after,
      current.status,
      access.userId,
      at,
      onBehalfReason,
      submission.id,
    );
    await this.audit.record(current, after);
    return after;
  }
  review(access: AccessContext, id: string, version: number, comment: string) {
    return this.locks.run(access, id, async (before) => {
      assertTaskReviewer(access, before);
      this.version(before, version);
      assertTaskReason(comment);
      assertTaskTransition(before.status, 'REWORK');
      const submission = await this.tasks.latestSubmission(before.id);
      return this.change(
        access,
        before,
        version,
        { status: 'REWORK' },
        comment,
        submission?.id,
      );
    });
  }
  async accept(access: AccessContext, id: string, cmd: AcceptTask) {
    const { acceptance, created } = await this.locks.run(
      access,
      id,
      async (before) => {
        assertTaskReviewer(access, before);
        // Повтор запроса возвращает прежнюю приёмку и не считается
        if (before.acceptance)
          return { acceptance: before.acceptance, created: false };
        this.version(before, cmd.version);
        assertTaskTransition(before.status, 'ACCEPTED');
        const submission = await this.tasks.latestSubmission(before.id);
        if (!submission) throw new DomainError('TASK_SUBMISSION_REQUIRED');
        const assignment = await this.assertCountable(access, before);
        await this.directory.assertQuantity(
          before.workUnitId,
          submission.quantity,
        );
        const at = this.clock.now();
        const after = await this.change(
          access,
          before,
          cmd.version,
          { status: 'ACCEPTED', acceptedAt: at },
          cmd.comment,
          submission.id,
        );
        const acceptance = await this.tasks.accept(
          after,
          access.userId,
          submission,
          assignment?.paymentTermId ?? null,
          at,
          cmd.comment,
        );
        await this.audit.acceptance(acceptance);
        // Сдельная строка — в той же транзакции: приёмка без неё не фиксируется (ADR-29 D1)
        await this.accruals.onAccepted(acceptance.id, access.userId);
        return { acceptance, created: true };
      },
    );
    if (created) this.metrics.taskAccepted();
    return acceptance;
  }
  cancel(access: AccessContext, id: string, version: number, reason: string) {
    return this.locks.run(access, id, async (before) => {
      assertTaskReviewer(access, before);
      this.version(before, version);
      assertTaskReason(reason);
      assertTaskTransition(before.status, 'CANCELLED');
      const after = await this.change(
        access,
        before,
        version,
        {
          status: 'CANCELLED',
          cancelledAt: this.clock.now(),
          cancelReason: reason,
        },
        reason,
      );
      await this.shoots.closeWithTask(id, reason, access.userId);
      return after;
    });
  }
  remove(access: AccessContext, id: string, version: number) {
    return this.locks.run(access, id, async (before) => {
      assertTaskReviewer(access, before);
      this.version(before, version);
      assertTaskDeletable(before.status);
      const after = await this.tasks.change(access, id, version, {
        deletedAt: this.clock.now(),
        deletedById: access.userId,
      });
      await this.audit.record(before, after);
      return { id: after.id, deleted: true };
    });
  }
  /**
   * Учитываемая работа: назначение действует и период начался (ТЗ §7). Иначе сдачу и
   * приёмку блокируем до переназначения уполномоченным лицом.
   */
  private async assertCountable(access: AccessContext, task: TaskRecord) {
    if (!task.assignmentId) return null;
    const day = businessDay(access, this.clock.now());
    const assignment = await this.projects.assignment(task.assignmentId, day);
    if (!assignment.active) throw new DomainError('TASK_ASSIGNMENT_INACTIVE');
    if (
      task.projectPeriodId &&
      !(await this.projects.periodStarted(task.projectPeriodId, day))
    )
      throw new DomainError('TASK_PERIOD_INVALID');
    return assignment;
  }
  private version(task: TaskRecord, expected: number) {
    if (task.version !== expected)
      throw new DomainError('CONCURRENT_MODIFICATION');
  }
  private async change(
    access: AccessContext,
    before: TaskRecord,
    version: number,
    fields: TaskMutation,
    comment?: string | null,
    submissionId?: string | null,
  ) {
    const after = await this.tasks.change(access, before.id, version, fields);
    await this.tasks.recordStatus(
      after,
      before.status,
      access.userId,
      this.clock.now(),
      comment,
      submissionId,
    );
    await this.audit.record(before, after);
    return after;
  }
}
