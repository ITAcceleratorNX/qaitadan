import type { Prisma, Role, User } from '@prisma/client';

/** Роли в порядке enum: одинаковый порядок в ответах API и в журнале изменений. */
export const USER_ROLES_SELECT = {
  select: { role: true },
  orderBy: { role: 'asc' },
} satisfies Prisma.User$rolesArgs;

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
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
