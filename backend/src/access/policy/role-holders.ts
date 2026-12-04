import { type Prisma, Role } from '@prisma/client';
import type { Permission } from './permissions';
import { needsDirections } from './role-assignment';
import { ROLE_GRANTS } from './role-grants';

/**
 * Условие на выданную роль: она даёт разрешение в направлении записи. Так модуль выбирает
 * людей по праву, а не по коду роли (ADR-26): например, кого можно назначить ответственным
 * за сделку. Используется внутри `roles: { some: … }` запроса к пользователям.
 *
 * directionId null — у записи направления ещё нет: подходит роль с любым направлением.
 * Роли, которым направления не нужны, действуют во всех.
 */
export function rolesGrantingWhere(
  permission: Permission,
  directionId: string | null,
): Prisma.UserRoleWhereInput {
  const roles = Object.values(Role).filter((role) =>
    ROLE_GRANTS[role].some((grant) => grant.permission === permission),
  );
  const everywhere = roles.filter((role) => !needsDirections(role));
  const inDirections = roles.filter(needsDirections);
  const options: Prisma.UserRoleWhereInput[] = [];
  if (everywhere.length > 0) options.push({ role: { in: everywhere } });
  if (inDirections.length > 0) {
    options.push({
      role: { in: inDirections },
      directions: { some: directionId ? { directionId } : {} },
    });
  }
  // Пустой OR внутри AND Prisma отбрасывает (ADR-8), поэтому «никто» — пустой список ролей
  return options.length > 0 ? { OR: options } : { role: { in: [] } };
}
