import { type AccessContext, P, type Permission } from '../../../access/policy';
import type { TaskActor, TaskReach } from '../domain/task-assignment-policy';
import type { WorkParent } from './work-parent';

const REACH: readonly (readonly [TaskReach, Permission])[] = [
  ['MEMBERS', P.TASK_ASSIGN_MEMBERS],
  ['MARKETING', P.TASK_ASSIGN_MARKETING],
  ['BY_PROJECT_ROLE', P.TASK_ASSIGN_BY_PROJECT_ROLE],
];

/**
 * Права постановщика в направлении записи: право роли одного направления не действует
 * в другом при совмещении ролей. Без совпадений по областям открывается только ALL.
 */
export function taskActor(
  access: AccessContext,
  parent: WorkParent,
): TaskActor {
  const assigned = { ASSIGNED: parent.actorMember };
  const allows = (permission: Permission) =>
    access.allows(permission, parent.directionId, assigned);
  return {
    global: access.allows(P.TASK_CREATE, parent.directionId, {}),
    inProject: allows(P.TASK_CREATE),
    reach: new Set(
      REACH.filter(([, permission]) => allows(permission)).map(
        ([reach]) => reach,
      ),
    ),
    member: parent.actorMember,
    projectRoles: parent.actorProjectRoles,
  };
}
