// Публичный API политики доступа: бизнес-модули импортируют только отсюда.
export { Authenticated, Public } from '../../platform/http/access-rule';
export { AccessContext } from './access-context';
export { CurrentAccess } from './current-access.decorator';
export { P, type Permission, type Scope } from './permissions';
export type { RoleAssignment, RoleRef } from './role-assignment';
export { rolesGrantingWhere } from './role-holders';
export { USER_ROLES_SELECT, assignmentsOf } from './role-rows';
export { RequirePermission } from './require-permission.decorator';
export { type ScopeCondition, scopeWhere } from './scope-where';
export {
  activeAssignmentPeriod,
  ownProjectAssignment,
  projectsInScope,
} from './project-membership';

export {
  tasksInScope,
  eventsInScope,
  workDealsInScope,
  type WorkAnchor,
} from './work-scope';
