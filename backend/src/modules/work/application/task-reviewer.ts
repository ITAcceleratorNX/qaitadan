import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import type { TaskRecord } from './task.types';

/**
 * Проверяет, правит и принимает задачу её постановщик. Вне команды проекта — только тот,
 * кто видит все задачи направления (ADR-24).
 */
export function assertTaskReviewer(access: AccessContext, task: TaskRecord) {
  if (
    task.assignerUserId !== access.userId ||
    (task.projectId &&
      !task.parent.actorMember &&
      !access.allows(P.TASK_READ, task.parent.directionId, {}))
  )
    throw new DomainError('TASK_REVIEW_FORBIDDEN');
}
