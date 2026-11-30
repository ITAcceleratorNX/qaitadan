import type { Prisma, Role, User } from '@prisma/client';
import { mustChangePassword } from './temporary-password';

/** Роли в порядке enum: одинаковый порядок в ответах API и в журнале изменений. */
export const USER_ROLES_SELECT = {
  select: { role: true },
  orderBy: { role: 'asc' },
} satisfies Prisma.User$rolesArgs;

export const WITH_ROLES = {
  roles: USER_ROLES_SELECT,
} satisfies Prisma.UserInclude;

export interface WithRoles {
  readonly roles: readonly { readonly role: Role }[];
}

export function rolesOf(user: WithRoles): Role[] {
  return user.roles.map(({ role }) => role);
}

/** Пользователь для ответов API и журнала: только перечисленные поля, без хеша пароля. */
export function toUserView(user: User & WithRoles) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    roles: rolesOf(user),
    isActive: user.isActive,
    /** Действует одноразовый пароль: пользователь ещё не задал свой. */
    mustChangePassword: mustChangePassword(user),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export type UserView = ReturnType<typeof toUserView>;
