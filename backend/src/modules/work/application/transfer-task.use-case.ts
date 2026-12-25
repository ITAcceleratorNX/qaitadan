import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { WorkDirectory } from '../../directory';
import { assertTaskAssignment } from '../domain/task-assignment-policy';
import { assertTaskOpen } from '../domain/task-policy';
import { TaskLocks } from './task-locks';
import { TaskRepository } from './task.repository';
import { TaskAudit } from './task-audit';
import { TaskTakeover } from './task-takeover';
import { taskActor } from './work-actors';
import { WorkParents } from './work-parent';
@Injectable()
export class TransferTaskUseCase {
  constructor(
    private readonly locks: TaskLocks,
    private readonly tasks: TaskRepository,
    private readonly directory: WorkDirectory,
    private readonly audit: TaskAudit,
    private readonly parents: WorkParents,
    private readonly takeover: TaskTakeover,
  ) {}
  execute(access: AccessContext, id: string, version: number, userId: string) {
    return this.locks.run(access, id, async (before) => {
      if (before.version !== version)
        throw new DomainError('CONCURRENT_MODIFICATION');
      assertTaskOpen(before.status);
      const actors = await this.directory.actors(
        [before.assignerUserId, userId],
        access.businessDate,
      );
      const assigner = actors.find((a) => a.id === before.assignerUserId);
      if (await this.takeover.assignerLeads(before, assigner))
        throw new DomainError('TASK_ASSIGNER_AVAILABLE');
      const candidate = actors.find((a) => a.id === userId);
      if (!candidate?.available || !candidate.access.can(P.TASK_CREATE))
        throw new DomainError('TASK_ASSIGNMENT_FORBIDDEN');
      const parent = await this.parents.read(
        candidate.access,
        { projectId: before.projectId, dealId: before.dealId },
        P.TASK_CREATE,
      );
      const recipient = await this.directory.employee(
        candidate.access,
        before.assigneeEmployeeId,
        before.projectId,
      );
      // Исторический получатель не выбирается заново: его увольнение не блокирует передачу сданной работы.
      assertTaskAssignment(
        taskActor(candidate.access, parent),
        { ...recipient, active: true },
        !!before.projectId,
      );
      const after = await this.tasks.change(access, id, version, {
        assignerUserId: userId,
      });
      await this.audit.record(before, after);
      return after;
    });
  }
}
