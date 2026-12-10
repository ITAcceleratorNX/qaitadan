import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { WorkDirectory } from '../../directory';
import { ProjectWorkFacade } from '../../projects';
import { canAssignTask } from '../domain/task-assignment-policy';
import { assertTaskOpen, assertTaskReason } from '../domain/task-policy';
import { businessDay } from './business-day';
import { TaskAudit } from './task-audit';
import { TaskLocks } from './task-locks';
import { TaskRepository } from './task.repository';
import type { TaskRecord } from './task.types';
import { taskActor } from './work-actors';
import type { WorkParent } from './work-parent';

export interface ReassignTask {
  readonly version: number;
  readonly assigneeEmployeeId: string;
  readonly assignmentId?: string | null;
  readonly reason: string;
}

/**
 * Замена исполнителя незавершённой задачи (ADR-28 D6, В3): та же задача переходит в
 * `ASSIGNED` к новому сотруднику. Принятое остаётся у прежнего назначения, сданную версию
 * сначала принимают или возвращают. История сохраняет прежнего исполнителя и причину.
 */
@Injectable()
export class ReassignTaskUseCase {
  constructor(
    private readonly locks: TaskLocks,
    private readonly tasks: TaskRepository,
    private readonly directory: WorkDirectory,
    private readonly projects: ProjectWorkFacade,
    private readonly audit: TaskAudit,
    private readonly clock: Clock,
  ) {}
  execute(access: AccessContext, id: string, cmd: ReassignTask) {
    return this.locks.run(access, id, async (before, parent) => {
      if (before.status === 'ON_REVIEW')
        throw new DomainError('TASK_REASSIGN_ON_REVIEW');
      assertTaskOpen(before.status);
      if (before.version !== cmd.version)
        throw new DomainError('CONCURRENT_MODIFICATION');
      assertTaskReason(cmd.reason);
      if (cmd.assigneeEmployeeId === before.assigneeEmployeeId)
        throw new DomainError('TASK_ASSIGNMENT_INVALID');
      await this.authorize(access, before, parent, cmd.assigneeEmployeeId);
      const assignmentId = await this.allocation(access, before, cmd);
      const after = await this.tasks.change(access, id, cmd.version, {
        assigneeEmployeeId: cmd.assigneeEmployeeId,
        assignmentId,
        status: 'ASSIGNED',
      });
      await this.tasks.recordStatus(
        after,
        before.status,
        access.userId,
        this.clock.now(),
        cmd.reason.trim(),
      );
      await this.audit.record(before, after);
      return after;
    });
  }
  /**
   * Право `task.reassign` в направлении записи или постановщик, которому правила ТЗ №2 §5
   * разрешают поставить задачу новому получателю.
   */
  private async authorize(
    access: AccessContext,
    task: TaskRecord,
    parent: WorkParent,
    employeeId: string,
  ) {
    const recipient = await this.directory.employee(
      access,
      employeeId,
      task.projectId,
    );
    const project = !!task.projectId;
    const reassigner =
      access.allows(P.TASK_REASSIGN, parent.directionId, {
        ASSIGNED: parent.actorMember,
      }) &&
      recipient.active &&
      (!project || recipient.projectMember);
    const assigner =
      task.assignerUserId === access.userId &&
      canAssignTask(taskActor(access, parent), recipient, project);
    if (!reassigner && !assigner)
      throw new DomainError('TASK_ASSIGNMENT_FORBIDDEN');
  }
  /** Учитываемая задача переходит в распределение нового исполнителя и проходит D2. */
  private async allocation(
    access: AccessContext,
    task: TaskRecord,
    cmd: ReassignTask,
  ) {
    if (!task.assignmentId || !task.projectId || !task.scopeItemId) {
      if (cmd.assignmentId) throw new DomainError('TASK_ASSIGNMENT_INVALID');
      return null;
    }
    const assignmentId = await this.projects.allocation(
      task.projectId,
      task.scopeItemId,
      cmd.assigneeEmployeeId,
      cmd.assignmentId,
      businessDay(access, this.clock.now()),
    );
    await this.projects.assertReservable(
      task.scopeItemId,
      assignmentId,
      task.plannedVolume ?? '0',
      task.id,
    );
    return assignmentId;
  }
}
