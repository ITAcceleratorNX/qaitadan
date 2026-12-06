import type { Prisma } from '@prisma/client';
import {
  type HeldRole,
  type RoleAssignment,
  toAssignment,
} from './role-assignment';
import type { RoleDefinition } from './role-definition';

/** Роль с правами и направлениями одним запросом (§3.6 плана настраиваемых ролей). */
export const ROLE_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  isSystem: true,
  isActive: true,
  directionMode: true,
  grants: {
    select: { resource: true, level: true, scope: true },
    orderBy: [{ resource: 'asc' }, { scope: 'asc' }],
  },
  directions: {
    select: { directionId: true },
    orderBy: { directionId: 'asc' },
  },
} satisfies Prisma.RoleSelect;

/** Порядок ролей в списках, ответах API и журнале. */
export const ROLE_ORDER = [
  { sortOrder: 'asc' },
  { name: 'asc' },
] satisfies Prisma.RoleOrderByWithRelationInput[];

export type RoleRow = Prisma.RoleGetPayload<{ select: typeof ROLE_SELECT }>;

export function toRoleDefinition({
  directions,
  ...role
}: RoleRow): RoleDefinition {
  return {
    ...role,
    directionIds: directions.map(({ directionId }) => directionId),
  };
}

/**
 * Роли пользователя с правами и направлениями, выбранными при выдаче. Роли — в порядке
 * ролей, направления — по id: одинаковый порядок в ответах API и в журнале.
 */
export const USER_ROLES_SELECT = {
  select: {
    role: { select: ROLE_SELECT },
    directions: {
      select: { directionId: true },
      orderBy: { directionId: 'asc' },
    },
  },
  orderBy: ROLE_ORDER.map((order) => ({ role: order })),
} satisfies Prisma.User$rolesArgs;

export interface WithRoles {
  readonly roles: readonly {
    readonly role: RoleRow;
    readonly directions: readonly { readonly directionId: string }[];
  }[];
}

export function heldRolesOf(user: WithRoles): HeldRole[] {
  return user.roles.map(({ role, directions }) => ({
    role: toRoleDefinition(role),
    directionIds: directions.map(({ directionId }) => directionId),
  }));
}

/** Права пользователя для AccessContext: строки USER_ROLES_SELECT. */
export function assignmentsOf(user: WithRoles): RoleAssignment[] {
  return heldRolesOf(user).map(toAssignment);
}
