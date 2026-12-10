import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { Clock } from '../../../platform/time/clock';
import { WorkDirectory } from '../../directory';
import { ProjectWorkFacade } from '../../projects';
import { canAssignTask } from '../domain/task-assignment-policy';
import { businessDay } from './business-day';
import { taskActor } from './work-actors';
import { WorkParents } from './work-parent';

export interface TaskOptionsFilter {
  readonly projectId?: string | null;
  readonly dealId?: string | null;
  readonly periodId?: string | null;
}

/**
 * Что можно выбрать в форме постановки (ADR-28 D1): получатели по правилам ТЗ №2 §5 и их
 * действующие распределения позиций с доступным объёмом. Окончательно всё проверяет
 * постановка под блокировкой проекта.
 */
@Injectable()
export class TaskOptionsQuery {
  constructor(
    private readonly parents: WorkParents,
    private readonly directory: WorkDirectory,
    private readonly projects: ProjectWorkFacade,
    private readonly clock: Clock,
  ) {}
  async options(access: AccessContext, filter: TaskOptionsFilter) {
    const parent = await this.parents.read(
      access,
      { projectId: filter.projectId ?? null, dealId: filter.dealId ?? null },
      P.TASK_CREATE,
    );
    const actor = taskActor(access, parent);
    const candidates = (
      await this.directory.candidates(access, parent.projectId)
    ).filter((c) => canAssignTask(actor, c, !!parent.projectId));
    const allocations = parent.projectId
      ? (
          await this.projects.allocationVolumes(
            parent.projectId,
            filter.periodId ?? null,
            businessDay(access, this.clock.now()),
          )
        ).filter((row) => row.active)
      : [];
    return candidates.map((c) => ({
      employeeId: c.id,
      fullName: c.fullName,
      allocations: allocations
        .filter((row) => row.employeeId === c.id)
        .map((row) => ({
          assignmentId: row.assignmentId,
          scopeItemId: row.scopeItemId,
          itemName: row.itemName,
          workUnitId: row.workUnitId,
          allocated: row.allocated,
          accepted: row.accepted,
          reserved: row.reserved,
          available: row.available,
        })),
    }));
  }
}
