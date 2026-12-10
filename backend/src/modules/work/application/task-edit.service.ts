import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { WorkDirectory } from '../../directory';
import { ProjectWorkFacade } from '../../projects';
import { assertTaskVolume } from '../domain/task-policy';
import { TaskAudit } from './task-audit';
import { TaskLocks } from './task-locks';
import { assertTaskReviewer } from './task-reviewer';
import { TaskRepository } from './task.repository';
import type { EditTask, TaskMutation, TaskRecord } from './task.types';

const EDITABLE = new Set(['ASSIGNED', 'IN_PROGRESS', 'REWORK']);

/**
 * Правка задачи постановщиком (ADR-28 D6). Привязка, тип и автор не меняются; на проверке
 * поля закрыты, чтобы план не поменялся под уже сданную версию.
 */
@Injectable()
export class TaskEditService {
  constructor(
    private readonly locks: TaskLocks,
    private readonly tasks: TaskRepository,
    private readonly directory: WorkDirectory,
    private readonly projects: ProjectWorkFacade,
    private readonly audit: TaskAudit,
  ) {}
  edit(access: AccessContext, id: string, cmd: EditTask) {
    return this.locks.run(access, id, async (before) => {
      assertTaskReviewer(access, before);
      if (before.version !== cmd.version)
        throw new DomainError('CONCURRENT_MODIFICATION');
      if (!EDITABLE.has(before.status))
        throw new DomainError('TASK_FIELDS_LOCKED');
      const fields: TaskMutation = {
        ...(cmd.title !== undefined && { title: cmd.title }),
        ...(cmd.description !== undefined && { description: cmd.description }),
        ...(cmd.dueAt !== undefined && {
          dueAt: cmd.dueAt === null ? null : new Date(cmd.dueAt),
        }),
        ...(cmd.plannedVolume !== undefined && {
          plannedVolume: await this.plan(before, cmd.plannedVolume),
        }),
      };
      const after = await this.tasks.change(access, id, cmd.version, fields);
      await this.audit.record(before, after);
      return after;
    });
  }
  /** Новый план: у учитываемой задачи обязателен и проходит проверку резерва (D2). */
  private async plan(task: TaskRecord, planned: string | null) {
    assertTaskVolume(planned, task.workUnitId);
    await this.directory.assertQuantity(task.workUnitId, planned);
    if (task.scopeItemId && task.assignmentId) {
      if (!planned) throw new DomainError('TASK_VOLUME_INVALID');
      await this.projects.assertReservable(
        task.scopeItemId,
        task.assignmentId,
        planned,
        task.id,
      );
    }
    return planned;
  }
}
