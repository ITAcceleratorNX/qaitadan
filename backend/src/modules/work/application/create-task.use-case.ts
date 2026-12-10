import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { WorkDirectory } from '../../directory';
import { ProjectWorkFacade } from '../../projects';
import { assertTaskAssignment } from '../domain/task-assignment-policy';
import { assertTaskVolume, assertTaskKind } from '../domain/task-policy';
import { TaskRepository } from './task.repository';
import { TaskAudit } from './task-audit';
import { WorkParents } from './work-parent';
import { taskActor } from './work-actors';
import { businessDay } from './business-day';
import type { NewTask } from './task.types';
@Injectable()
export class CreateTaskUseCase {
  constructor(
    private readonly parents: WorkParents,
    private readonly tasks: TaskRepository,
    private readonly directory: WorkDirectory,
    private readonly projects: ProjectWorkFacade,
    private readonly audit: TaskAudit,
    private readonly clock: Clock,
  ) {}
  execute(access: AccessContext, fields: NewTask) {
    return this.parents.withParent(
      access,
      fields,
      P.TASK_CREATE,
      async (parent) => {
        if (['COMPLETED', 'TERMINATED', 'LOST', 'WON'].includes(parent.status))
          throw new DomainError('WORK_SOURCE_CLOSED');
        // Вид задачи — до проверок исполнителя: системную стратсессию не ставят никому
        assertTaskKind(fields.type, parent, fields.projectPeriodId);
        const recipient = await this.directory.employee(
          access,
          fields.assigneeEmployeeId,
          parent.projectId,
        );
        assertTaskAssignment(
          taskActor(access, parent),
          recipient,
          !!parent.projectId,
        );
        const item = parent.projectId
          ? await this.parents.scope(
              parent.projectId,
              fields.projectPeriodId,
              fields.scopeItemId,
            )
          : null;
        const unit = fields.workUnitId ?? item?.workUnitId ?? null;
        if (item && unit !== item.workUnitId)
          throw new DomainError('TASK_SOURCE_INVALID');
        if (unit && !item) await this.directory.unit(unit);
        assertTaskVolume(fields.plannedVolume, unit);
        await this.directory.assertQuantity(unit, fields.plannedVolume);
        const assignmentId = await this.reserve(
          access,
          parent.projectId,
          item,
          fields,
        );
        const task = await this.tasks.create(access, parent, {
          ...fields,
          workUnitId: unit,
          assignmentId,
        });
        await this.tasks.recordStatus(
          task,
          null,
          access.userId,
          this.clock.now(),
        );
        await this.audit.record(null, task);
        return task;
      },
    );
  }
  /**
   * Учитываемая задача — позиция с единицей работ (ADR-28 D1–D2) — резервирует план в персональном распределении
   * исполнителя: оно действует на дату, а принятое и резерв с новым планом не больше
   * персонального и договорного плана. Проект уже заблокирован `withParent()`.
   */
  private async reserve(
    access: AccessContext,
    projectId: string | null,
    item: { id: string } | null,
    fields: NewTask,
  ): Promise<string | null> {
    if (!projectId || !item) {
      if (fields.assignmentId) throw new DomainError('TASK_ASSIGNMENT_INVALID');
      return null;
    }
    if (!fields.plannedVolume) throw new DomainError('TASK_VOLUME_INVALID');
    const assignmentId = await this.projects.allocation(
      projectId,
      item.id,
      fields.assigneeEmployeeId,
      fields.assignmentId,
      businessDay(access, this.clock.now()),
    );
    await this.projects.assertReservable(
      item.id,
      assignmentId,
      fields.plannedVolume,
    );
    return assignmentId;
  }
}
