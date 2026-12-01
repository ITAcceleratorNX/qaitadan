import type { Prisma, Role, User } from '@prisma/client';
import {
  type RoleAssignment,
  needsDirections,
  roleCodes,
} from '../policy/role-assignment';
import { mustChangePassword } from './temporary-password';

/**
 * Роли в порядке enum, направления — по id: одинаковый порядок в ответах API и в журнале.
 */
export const USER_ROLES_SELECT = {
  select: {
    role: true,
    directions: {
      select: { directionId: true },
      orderBy: { directionId: 'asc' },
    },
  },
  orderBy: { role: 'asc' },
} satisfies Prisma.User$rolesArgs;

export const WITH_ROLES = {
  roles: USER_ROLES_SELECT,
} satisfies Prisma.UserInclude;

export interface WithRoles {
  readonly roles: readonly {
    readonly role: Role;
    readonly directions: readonly { readonly directionId: string }[];
  }[];
}

export function assignmentsOf(user: WithRoles): RoleAssignment[] {
  return user.roles.map(({ role, directions }) => ({
    role,
    directionIds: needsDirections(role)
      ? directions.map(({ directionId }) => directionId)
      : null,
  }));
}

export function rolesOf(user: WithRoles): Role[] {
  return roleCodes(assignmentsOf(user));
}

/** Пользователь для ответов API и журнала: только перечисленные поля, без хеша пароля. */
export function toUserView(user: User & WithRoles) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    roles: assignmentsOf(user),
    isActive: user.isActive,
    /** Действует одноразовый пароль: пользователь ещё не задал свой. */
    mustChangePassword: mustChangePassword(user),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export type UserView = ReturnType<typeof toUserView>;
