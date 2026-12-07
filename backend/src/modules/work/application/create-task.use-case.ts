import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { WorkDirectory } from '../../directory';
import { assertTaskAssignment } from '../domain/task-assignment-policy';
import { assertTaskVolume, assertTaskKind } from '../domain/task-policy';
import { TaskRepository } from './task.repository';
import { TaskAudit } from './task-audit';
import { WorkParents } from './work-parent';
import { taskActor } from './work-actors';
import type { NewTask } from './task.types';
@Injectable()
export class CreateTaskUseCase {
  constructor(
    private readonly parents: WorkParents,
    private readonly tasks: TaskRepository,
    private readonly directory: WorkDirectory,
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
        assertTaskKind(fields.type, parent, fields.projectPeriodId);
        const task = await this.tasks.create(access, parent, {
          ...fields,
          workUnitId: unit,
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
}
