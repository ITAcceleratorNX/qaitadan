import type {
  AccessLevel,
  AccessRequirement,
  AccessResource,
} from './access-levels';
import { OPERATIONS_RESOURCES } from './access-resources-operations';
import { SALES_RESOURCES } from './access-resources-sales';
import { type Grant, P, type Permission, type Scope } from './permissions';

export {
  ACCESS_SECTIONS,
  type AccessLevel,
  type AccessRequirement,
  type AccessResource,
  type AccessSection,
} from './access-levels';

/**
 * Каталог доступа (ADR-26, §3.1 плана настраиваемых ролей): что вообще можно разрешить
 * роли, в каких областях и насколько это опасно. Роли и их права хранятся в базе
 * (`roles`, `role_grants`), а здесь — только варианты, из которых их собирают.
 *
 * Каталог меняется только PR с тестом (access-catalog.spec.ts). Новое разрешение получает
 * место здесь или в SYSTEM_ONLY_PERMISSIONS: иначе тест не пропустит.
 */

export const ACCESS_CATALOG: readonly AccessResource[] = [
  ...SALES_RESOURCES,
  ...OPERATIONS_RESOURCES,
];

/**
 * Разрешения только системных ролей (решение ПМ, №34): их нет в каталоге, поэтому
 * настраиваемой роли их не выдать. Права системных ролей — system-roles.ts.
 */
export const SYSTEM_ONLY_PERMISSIONS: readonly Permission[] = [
  P.USERS_MANAGE,
  P.USERS_MANAGE_STANDARD,
  P.USERS_MANAGE_MANAGEMENT,
  P.ROLES_READ,
  P.ROLES_MANAGE,
  P.DIRECTIONS_MANAGE,
  P.PERSONAL_DATA_EXPORT,
  P.PERSONAL_DATA_ERASE,
];

const RESOURCES: ReadonlyMap<string, AccessResource> = new Map(
  ACCESS_CATALOG.map((item) => [item.code, item]),
);

/** Строка role_grants: уровень ресурса в области. */
export interface ResourceGrant {
  readonly resource: string;
  readonly level: string;
  readonly scope: Scope;
}

/** Уровень ресурса; undefined — такого нет в каталоге. */
export function findLevel(
  resourceCode: string,
  levelCode: string,
): AccessLevel | undefined {
  return RESOURCES.get(resourceCode)?.levels.find(
    ({ code }) => code === levelCode,
  );
}

/**
 * Разрешения строк role_grants. Неизвестный ресурс, уровень или недопустимая область
 * прав не дают: так строка, которую каталог уже не знает, ничего не открывает.
 */
export function expandGrants(rows: readonly ResourceGrant[]): Grant[] {
  return rows.flatMap(({ resource: code, level, scope }) => {
    const found = findLevel(code, level);
    if (!found?.scopes.includes(scope)) return [];
    return found.permissions.map((permission) => ({ permission, scope }));
  });
}

/** Уровень held ресурса включает уровень required: уровни вложены по построению. */
export function levelIncludes(
  resourceCode: string,
  held: string,
  required: string,
): boolean {
  const codes = RESOURCES.get(resourceCode)?.levels.map(({ code }) => code);
  const heldAt = codes?.indexOf(held) ?? -1;
  const requiredAt = codes?.indexOf(required) ?? -1;
  return requiredAt >= 0 && heldAt >= requiredAt;
}

/** Строка прав и требование её уровня, которое роль не выполняет. */
export interface MissingRequirement {
  readonly grant: ResourceGrant;
  readonly required: AccessRequirement;
}

/**
 * Невыполненные требования уровней (AccessLevel.requires): нужный ресурс должен быть
 * не ниже указанного уровня в той же области или во всех.
 */
export function missingRequirements(
  grants: readonly ResourceGrant[],
): MissingRequirement[] {
  return grants.flatMap((grant) =>
    (findLevel(grant.resource, grant.level)?.requires ?? [])
      .filter(
        (required) =>
          !grants.some(
            (held) =>
              held.resource === required.resource &&
              (held.scope === grant.scope || held.scope === 'ALL') &&
              levelIncludes(held.resource, held.level, required.level),
          ),
      )
      .map((required) => ({ grant, required })),
  );
}

/** Чувствительный уровень в области, где видны чужие записи (§3.5 плана ролей). */
export function isSensitiveGrant({
  resource: code,
  level,
  scope,
}: ResourceGrant) {
  return scope !== 'SELF' && findLevel(code, level)?.sensitive === true;
}

/** Уровни ресурсов, которые дают разрешение: для выбора людей по праву в запросах. */
export function levelsGranting(permission: Permission): readonly {
  readonly resource: string;
  readonly level: string;
  readonly scopes: readonly Scope[];
}[] {
  return ACCESS_CATALOG.flatMap(({ code, levels }) =>
    levels
      .filter(({ permissions }) => permissions.includes(permission))
      .map(({ code: level, scopes }) => ({ resource: code, level, scopes })),
  );
}
