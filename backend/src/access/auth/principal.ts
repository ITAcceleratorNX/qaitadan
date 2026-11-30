import type { Prisma } from '@prisma/client';
import { AccessContext } from '../policy/access-context';
import { USER_ROLES_SELECT, rolesOf, toUserView } from '../users/user.view';

/** Всё, что нужно для расчёта прав пользователя, одним запросом. */
export const PRINCIPAL_INCLUDE = {
  roles: USER_ROLES_SELECT,
  employee: { select: { id: true, isActive: true } },
} satisfies Prisma.UserInclude;

type Principal = Prisma.UserGetPayload<{ include: typeof PRINCIPAL_INCLUDE }>;

/** Архивный сотрудник не даёт доступа к «своим» данным. */
export function toAccessContext(user: Principal): AccessContext {
  const employeeId = user.employee?.isActive ? user.employee.id : null;
  return new AccessContext(user.id, rolesOf(user), employeeId);
}

/** Текущий пользователь для фронтенда: по permissions он показывает разделы и кнопки. */
export function toSessionUser(user: Principal) {
  const { employeeId, permissions } = toAccessContext(user);
  return { ...toUserView(user), employeeId, permissions };
}
