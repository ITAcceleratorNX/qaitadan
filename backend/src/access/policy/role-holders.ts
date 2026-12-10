import type { Prisma } from '@prisma/client';
import { levelsGranting } from './access-catalog';
import type { Permission, Scope } from './permissions';
import { SYSTEM_ROLE_CODES, SYSTEM_ROLE_GRANTS } from './system-roles';

/** Личные области от направлений не зависят (как в AccessContext). */
const PERSONAL: ReadonlySet<Scope> = new Set<Scope>(['PARTICIPANT', 'SELF']);

/** Строки role_grants, которые дают разрешение: уровни каталога в личных или прочих областях. */
function grantRows(
  permission: Permission,
  personal: boolean,
  only?: readonly Scope[],
): Prisma.RoleGrantWhereInput[] {
  return levelsGranting(permission).flatMap(({ resource, level, scopes }) => {
    const matching = scopes.filter(
      (scope) =>
        PERSONAL.has(scope) === personal && (!only || only.includes(scope)),
    );
    return matching.length > 0
      ? [{ resource, level, scope: { in: matching } }]
      : [];
  });
}

/**
 * Условие на выданную роль: она даёт разрешение в направлении записи. Так модуль выбирает
 * людей по праву, а не по коду роли (ADR-26): например, кого можно назначить ответственным
 * за сделку. Используется внутри `roles: { some: … }` запроса к пользователям.
 *
 * directionId null — у записи направления ещё нет: подходит роль с любым направлением.
 * Права системных ролей заданы в коде, остальных — строками role_grants.
 * scopes — только права в этих областях: например, «во всех проектах», а не «где назначен».
 */
export function rolesGrantingWhere(
  permission: Permission,
  directionId: string | null,
  scopes?: readonly Scope[],
): Prisma.UserRoleWhereInput {
  const options: Prisma.UserRoleWhereInput[] = [];
  const system = SYSTEM_ROLE_CODES.filter((code) =>
    SYSTEM_ROLE_GRANTS[code].some(
      (grant) =>
        grant.permission === permission &&
        (!scopes || scopes.includes(grant.scope)),
    ),
  );
  if (system.length > 0) {
    options.push({ role: { isSystem: true, code: { in: system } } });
  }

  const personal = grantRows(permission, true, scopes);
  if (personal.length > 0) {
    options.push({
      role: { isSystem: false, grants: { some: { OR: personal } } },
    });
  }

  const limited = grantRows(permission, false, scopes);
  if (limited.length > 0) {
    const grants = { some: { OR: limited } };
    const inDirection = { some: directionId ? { directionId } : {} };
    options.push(
      { role: { isSystem: false, directionMode: 'ALL', grants } },
      {
        role: {
          isSystem: false,
          directionMode: 'FIXED',
          grants,
          directions: inDirection,
        },
      },
      {
        role: { isSystem: false, directionMode: 'ON_ASSIGNMENT', grants },
        directions: inDirection,
      },
    );
  }
  // Пустой OR внутри AND Prisma отбрасывает (ADR-8), поэтому «никто» — пустой список ролей
  return options.length > 0 ? { OR: options } : { roleId: { in: [] } };
}
