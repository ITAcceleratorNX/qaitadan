import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { WorkDirectory } from '../../directory';
import type { TaskRecord } from './task.types';
import { WorkParents } from './work-parent';

type WorkActor = Awaited<ReturnType<WorkDirectory['readActors']>>[number];

/**
 * Проверяет, правит и отменяет задачу только её постановщик (task-reviewer.ts). Если он ушёл
 * или больше не участвует в проекте, задача застревает, поэтому её передают другому.
 */
@Injectable()
export class TaskTakeover {
  constructor(
    private readonly directory: WorkDirectory,
    private readonly parents: WorkParents,
  ) {}
  /** Может ли постановщик и дальше вести задачу: действует и видит её проект. */
  async assignerLeads(
    task: TaskRecord,
    assigner: WorkActor | undefined,
  ): Promise<boolean> {
    if (!assigner?.available) return false;
    if (!task.projectId) return true;
    if (assigner.access.allows(P.TASK_READ, task.parent.directionId, {}))
      return true;
    try {
      const { actorMember } = await this.parents.read(
        assigner.access,
        { projectId: task.projectId },
        P.TASK_READ,
      );
      return actorMember;
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND')
        return false;
      throw error;
    }
  }
  /** Подсказка карточке: взять задачу себе вместо выбывшего постановщика. */
  async offered(access: AccessContext, task: TaskRecord): Promise<boolean> {
    const open = task.status !== 'ACCEPTED' && task.status !== 'CANCELLED';
    const manual =
      task.type !== 'STRATEGY_SESSION' && task.type !== 'PROLONGATION_REPORT';
    if (!open || !manual || task.assignerUserId === access.userId) return false;
    const { directionId } = task.parent;
    if (
      !access.allows(P.TASK_REASSIGN, directionId, {}) ||
      !access.allows(P.TASK_CREATE, directionId, {})
    )
      return false;
    const [assigner] = await this.directory.readActors(
      [task.assignerUserId],
      access.businessDate,
    );
    return !(await this.assignerLeads(task, assigner));
  }
}
