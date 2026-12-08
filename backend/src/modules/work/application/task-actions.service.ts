import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { WorkDirectory } from '../../directory';
import { assertTaskExecutor } from '../domain/task-assignment-policy';
import {
  acceptedVolume,
  assertTaskDeletable,
  assertTaskTransition,
  assertTaskReason,
} from '../domain/task-policy';
import { TaskLocks } from './task-locks';
import { TaskRepository } from './task.repository';
import { TaskAudit } from './task-audit';
import { WorkMetrics } from './work-metrics';
import type { AcceptTask, TaskRecord, TaskMutation } from './task.types';
@Injectable()
export class TaskActionsService {
  constructor(
    private readonly locks: TaskLocks,
    private readonly tasks: TaskRepository,
    private readonly directory: WorkDirectory,
    private readonly audit: TaskAudit,
    private readonly clock: Clock,
    private readonly metrics: WorkMetrics,
  ) {}
  execute(
    access: AccessContext,
    id: string,
    version: number,
    to: 'IN_PROGRESS' | 'ON_REVIEW',
  ) {
    return this.locks.run(access, id, async (before) => {
      const recipient = await this.directory.employee(
        access,
        before.assigneeEmployeeId,
        before.projectId,
      );
      assertTaskExecutor(
        recipient.userId === access.userId &&
          access.employeeId === recipient.id,
        recipient.active,
        recipient.projectMember,
        recipient.hadMembership,
      );
      this.version(before, version);
      assertTaskTransition(before.status, to);
      return this.change(access, before, version, {
        status: to,
        ...(to === 'ON_REVIEW' ? { submittedAt: this.clock.now() } : {}),
      });
    });
  }
  review(access: AccessContext, id: string, version: number, comment: string) {
    return this.locks.run(access, id, async (before) => {
      this.reviewer(access, before);
      this.version(before, version);
      assertTaskReason(comment);
      assertTaskTransition(before.status, 'REWORK');
      return this.change(
        access,
        before,
        version,
        { status: 'REWORK' },
        comment,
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
        const volume = acceptedVolume(before.workUnitId, cmd.acceptedVolume);
        await this.directory.assertQuantity(before.workUnitId, volume);
        const at = this.clock.now();
        const after = await this.change(
          access,
          before,
          cmd.version,
          { status: 'ACCEPTED', acceptedAt: at },
          cmd.comment,
        );
        const acceptance = await this.tasks.accept(
          after,
          access.userId,
          volume,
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
  ) {
    const after = await this.tasks.change(access, before.id, version, fields);
    await this.tasks.recordStatus(
      after,
      before.status,
      access.userId,
      this.clock.now(),
      comment,
    );
    await this.audit.record(before, after);
    return after;
  }
}
