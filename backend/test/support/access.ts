import type { Role } from '@prisma/client';
import { AccessContext } from '../../src/access/policy';
import {
  type RoleAssignment,
  needsDirections,
} from '../../src/access/policy/role-assignment';

/**
 * Роли с направлениями: ролям, которым они нужны, — указанные, остальным — null.
 */
export function assign(
  roles: readonly Role[],
  directionIds: readonly string[],
): RoleAssignment[] {
  return roles.map((role) => ({
    role,
    directionIds: needsDirections(role) ? directionIds : null,
  }));
}

/** Контекст доступа для тестов правил, без базы и входа. */
export function accessFor(
  roles: readonly Role[],
  options: {
    readonly userId?: string;
    readonly employeeId?: string | null;
    readonly directionIds?: readonly string[];
  } = {},
): AccessContext {
  const {
    userId = 'user-1',
    employeeId = 'employee-1',
    directionIds = ['direction-1'],
  } = options;
  return new AccessContext(userId, assign(roles, directionIds), employeeId);
}
