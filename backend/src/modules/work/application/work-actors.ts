import type { AccessContext } from '../../../access/policy';
import type { TaskActor } from '../domain/task-assignment-policy';
import type { WorkParent } from './work-parent';
/** Роль одного направления не должна получить область другого при совмещении ролей. */
export function taskActor(
  access: AccessContext,
  parent: WorkParent,
): TaskActor {
  const roles = access.assignments
    .filter(
      (a) =>
        ['CEO', 'OPERATIONS_DIRECTOR'].includes(a.role) ||
        (parent.directionId !== null &&
          a.directionIds?.includes(parent.directionId)),
    )
    .map((a) => a.role);
  return {
    roles,
    member: parent.actorMember,
    projectRoles: parent.actorProjectRoles,
  };
}
