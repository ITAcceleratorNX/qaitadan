import type { Prisma, User } from '@prisma/client';
import { needsDirections } from '../policy/role-definition';
import type { RoleDefinition } from '../policy/role-definition';
import {
  USER_ROLES_SELECT,
  type WithRoles,
  heldRolesOf,
} from '../policy/role-rows';
import { mustChangePassword } from './temporary-password';

export const WITH_ROLES = {
  roles: USER_ROLES_SELECT,
} satisfies Prisma.UserInclude;

export function roleDefinitionsOf(user: WithRoles): RoleDefinition[] {
  return heldRolesOf(user).map(({ role }) => role);
}

/**
 * Роль в ответах API и журнале. До PR-R4 роли выдают и показывают по коду: он есть у всех
 * ролей, которые можно выдать. У роли без кода вместо него — id.
 */
export function roleKey(role: RoleDefinition): string {
  return role.code ?? role.id;
}

export function rolesOf(user: WithRoles): string[] {
  return roleDefinitionsOf(user).map(roleKey);
}

/** Пользователь для ответов API и журнала: только перечисленные поля, без хеша пароля. */
export function toUserView(user: User & WithRoles) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    roles: heldRolesOf(user).map(({ role, directionIds }) => ({
      role: roleKey(role),
      directionIds: needsDirections(role) ? [...directionIds] : null,
    })),
    isActive: user.isActive,
    /** Действует одноразовый пароль: пользователь ещё не задал свой. */
    mustChangePassword: mustChangePassword(user),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export type UserView = ReturnType<typeof toUserView>;
