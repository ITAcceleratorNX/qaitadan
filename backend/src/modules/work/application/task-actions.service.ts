import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { WorkDirectory } from '../../directory';
import { assertTaskExecutor } from '../domain/task-assignment-policy';
import { ProjectWorkFacade } from '../../projects';
import {
  assertTaskDeletable,
  assertTaskTransition,
  assertTaskReason,
  submittedQuantity,
} from '../domain/task-policy';
import { businessDay } from './business-day';
import { TaskLocks } from './task-locks';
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
  ) {}
  /** Исполнитель начинает работу или возвращается к ней после доработки. */
  start(access: AccessContext, id: string, version: number) {
    return this.locks.run(access, id, async (before) => {
      await this.executor(access, before);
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
      await this.executor(access, before);
      this.version(before, cmd.version);
      assertTaskTransition(before.status, 'ON_REVIEW');
      await this.assertCountable(access, before);
      const unit = await this.directory.unitRules(before.workUnitId);
      const quantity = submittedQuantity(
        {
          workUnitId: before.workUnitId,
          tracksDuration: unit.tracksDuration,
          plannedVolume: before.plannedVolume,
          counted: !!before.scopeItemId && !!before.workUnitId,
        },
        cmd,
      );
      await this.directory.assertQuantity(before.workUnitId, quantity);
      const at = this.clock.now();
      const after = await this.tasks.change(access, before.id, cmd.version, {
        status: 'ON_REVIEW',
        submittedAt: at,
      });
      const submission = await this.tasks.submit(
        after,
        access.userId,
        cmd,
        quantity,
        at,
      );
      await this.tasks.recordStatus(
        after,
        before.status,
        access.userId,
        at,
        null,
        submission.id,
      );
      await this.audit.record(before, after);
      return after;
    });
  }
  review(access: AccessContext, id: string, version: number, comment: string) {
    return this.locks.run(access, id, async (before) => {
      this.reviewer(access, before);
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
        this.reviewer(access, before);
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
        return { acceptance, created: true };
      },
    );
    if (created) this.metrics.taskAccepted();
    return acceptance;
  }
  cancel(access: AccessContext, id: string, version: number, reason: string) {
    return this.locks.run(access, id, async (before) => {
      this.reviewer(access, before);
      this.version(before, version);
      assertTaskReason(reason);
      assertTaskTransition(before.status, 'CANCELLED');
      return this.change(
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
    });
  }
  remove(access: AccessContext, id: string, version: number) {
    return this.locks.run(access, id, async (before) => {
      this.reviewer(access, before);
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
  /** Начать и сдать может только действующий исполнитель своей задачи. */
  private async executor(access: AccessContext, task: TaskRecord) {
    const recipient = await this.directory.employee(
      access,
      task.assigneeEmployeeId,
      task.projectId,
    );
    assertTaskExecutor(
      recipient.userId === access.userId && access.employeeId === recipient.id,
      recipient.active,
      recipient.projectMember,
      recipient.hadMembership,
    );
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
  private reviewer(access: AccessContext, task: TaskRecord) {
    if (
      task.assignerUserId !== access.userId ||
      (task.projectId &&
        !task.parent.actorMember &&
        // Вне команды принимает только тот, кто видит все задачи направления
        !access.allows(P.TASK_READ, task.parent.directionId, {}))
    )
      throw new DomainError('TASK_REVIEW_FORBIDDEN');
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
