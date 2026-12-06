import { AccessContext } from '../../src/access/policy';
import type { ResourceGrant } from '../../src/access/policy/access-catalog';
import type {
  HeldRole,
  RoleAssignment,
} from '../../src/access/policy/role-assignment';
import type { RoleDefinition } from '../../src/access/policy/role-definition';
import {
  DEFAULT_ROLE_GRANTS,
  DEFAULT_ROLE_LEVELS,
} from './default-role-grants';
import { type Role, needsDirections } from './roles';

/** Роли для запроса API: ролям, у которых выбирают направления, — указанные, остальным — null. */
export function assign(
  roles: readonly Role[],
  directionIds: readonly string[],
): { role: Role; directionIds: readonly string[] | null }[] {
  return roles.map((role) => ({
    role,
    directionIds: needsDirections(role) ? directionIds : null,
  }));
}

/**
 * Выданная роль для AccessContext без базы. Права — из эталона ролей по умолчанию: с правами ролей
 * в базе её сверяет role-defaults.int-spec.ts. id и название роли — её код.
 * directionIds: null — роль действует во всех направлениях.
 */
export function assignmentOf(
  role: Role,
  directionIds: readonly string[] | null = null,
): RoleAssignment {
  return {
    roleId: role,
    roleName: role,
    grants: DEFAULT_ROLE_GRANTS[role],
    directionIds,
  };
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
  return new AccessContext(
    userId,
    roles.map((role) =>
      assignmentOf(role, needsDirections(role) ? directionIds : null),
    ),
    employeeId,
  );
}

/** Строки role_grants, которые дают уровень MANAGEMENT и STANDARD (account-level.ts). */
const SENSITIVE_ROW: ResourceGrant = {
  resource: 'deals',
  level: 'READ',
  scope: 'RESPONSIBLE',
};
const ORDINARY_ROW: ResourceGrant = {
  resource: 'tasks',
  level: 'READ',
  scope: 'ASSIGNED',
};

/**
 * Роль для unit-тестов политики без базы. Уровень — как у роли по умолчанию, права —
 * одна строка, которая даёт этот уровень. Настоящие права ролей по умолчанию и их уровни
 * сверяет с базой role-defaults.int-spec.ts.
 */
export function definitionOf(role: Role): RoleDefinition {
  const level = DEFAULT_ROLE_LEVELS[role];
  const grants = { MANAGEMENT: [SENSITIVE_ROW], STANDARD: [ORDINARY_ROW] };
  return {
    id: role,
    code: role,
    name: role,
    description: role,
    isSystem: level === 'SERVER',
    isActive: level !== 'CLOSED',
    directionMode: needsDirections(role) ? 'ON_ASSIGNMENT' : 'ALL',
    directionIds: [],
    grants: level === 'MANAGEMENT' || level === 'STANDARD' ? grants[level] : [],
  };
}

/** Выданная роль с направлениями, выбранными при выдаче. */
export function heldOf(
  role: Role,
  directionIds: readonly string[] = [],
): HeldRole {
  return { role: definitionOf(role), directionIds };
}
