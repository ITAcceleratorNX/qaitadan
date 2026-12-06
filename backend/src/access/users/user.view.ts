import type { Prisma, User } from '@prisma/client';
import { directionsOf } from '../policy/role-assignment';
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

/** Роли для ответов, где нужны только их названия. */
export function roleRefsOf(user: WithRoles) {
  return roleDefinitionsOf(user).map(({ id, name }) => ({ id, name }));
}

/**
 * Пользователь для ответов API и журнала: только перечисленные поля, без хеша пароля.
 * Название роли — на момент ответа: в журнале видно, как она называлась тогда.
 */
export function toUserView(user: User & WithRoles) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    roles: heldRolesOf(user).map((held) => {
      const directionIds = directionsOf(held);
      return {
        roleId: held.role.id,
        name: held.role.name,
        directionIds: directionIds && [...directionIds],
      };
    }),
    isActive: user.isActive,
    /** Действует одноразовый пароль: пользователь ещё не задал свой. */
    mustChangePassword: mustChangePassword(user),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export type UserView = ReturnType<typeof toUserView>;
