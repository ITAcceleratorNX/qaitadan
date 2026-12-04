import type { Prisma } from '@prisma/client';
import { AccessContext } from '../policy/access-context';
import { USER_ROLES_SELECT, assignmentsOf } from '../policy/role-rows';
import { mustChangePassword } from '../users/temporary-password';
import { toUserView } from '../users/user.view';

/** Всё, что нужно для расчёта прав пользователя, одним запросом. */
export const PRINCIPAL_INCLUDE = {
  roles: USER_ROLES_SELECT,
  employee: { select: { id: true, isActive: true } },
} satisfies Prisma.UserInclude;

export type Principal = Prisma.UserGetPayload<{
  include: typeof PRINCIPAL_INCLUDE;
}>;

/** Архивный сотрудник не даёт доступа к «своим» данным. */
export function toAccessContext(
  user: Principal,
  sessionId: string | null,
  businessDate: string | null = null,
): AccessContext {
  return new AccessContext(
    user.id,
    assignmentsOf(user),
    user.employee?.isActive ? user.employee.id : null,
    sessionId,
    mustChangePassword(user),
    businessDate,
  );
}

/** Текущий пользователь для фронтенда: по grants он показывает разделы и кнопки. */
export function toSessionUser(user: Principal, sessionId: string | null) {
  const { employeeId, grants } = toAccessContext(user, sessionId);
  return { ...toUserView(user), employeeId, grants };
}
