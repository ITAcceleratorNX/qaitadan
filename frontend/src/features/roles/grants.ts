import type {
  AccessCatalogResponse,
  AccessLevelResponse,
  AccessResourceResponse,
  AccountLevel,
  RoleGrantResponse,
  RolePermissionResponse,
  Scope,
} from '../../shared/api/schema';

/**
 * Права роли на экране «Роли»: уровни ресурсов каталога в областях. Те же правила
 * проверяет backend (`role-draft.ts`); здесь — чтобы показать уровень и подсказки сразу.
 */
export type Grant = { resource: string; level: string; scope: Scope };
export type Catalog = AccessCatalogResponse;

export const grantKey = ({ resource, scope }: Grant) => `${resource}:${scope}`;

export const findResource = (catalog: Catalog, code: string) =>
  catalog.resources.find((resource) => resource.code === code);

export const findLevel = (
  catalog: Catalog,
  { resource, level }: Pick<Grant, 'resource' | 'level'>,
): AccessLevelResponse | undefined =>
  findResource(catalog, resource)?.levels.find(({ code }) => code === level);

/** «Клиенты: чтение, все записи». Без каталога (нет права roles.read) — коды. */
export function grantLabel(catalog: Catalog | undefined, grant: Grant) {
  const resource = catalog && findResource(catalog, grant.resource);
  const level = catalog && findLevel(catalog, grant);
  const scope = catalog?.scopes.find(({ code }) => code === grant.scope);
  return `${resource?.name ?? grant.resource}: ${(level?.name ?? grant.level).toLowerCase()}, ${(scope?.name ?? grant.scope).toLowerCase()}`;
}

/** Чужие деньги, маржа, ставки, личные данные: роль с таким правом — «Руководство». */
export const isSensitive = (catalog: Catalog, grant: Grant) =>
  grant.scope !== 'SELF' && findLevel(catalog, grant)?.sensitive === true;

/** Уровень настраиваемой роли; системная — всегда SERVER. */
export function levelOf(
  catalog: Catalog,
  grants: readonly Grant[],
): AccountLevel {
  return grants.some((grant) => isSensitive(catalog, grant))
    ? 'MANAGEMENT'
    : 'STANDARD';
}

const levelIndex = (resource: AccessResourceResponse, level: string) =>
  resource.levels.findIndex(({ code }) => code === level);

/** Новое право: самый узкий уровень и самая узкая свободная область. */
export function newGrant(
  resource: AccessResourceResponse,
  taken: readonly Grant[],
): Grant | null {
  const [first] = resource.levels;
  const scope = first?.scopes.findLast(
    (candidate) =>
      !taken.some(
        (grant) =>
          grant.resource === resource.code && grant.scope === candidate,
      ),
  );
  return first && scope
    ? { resource: resource.code, level: first.code, scope }
    : null;
}

/** Другой уровень: если прежней области у него нет, берётся самая узкая из его областей. */
export function withLevel(
  catalog: Catalog,
  grant: Grant,
  level: string,
): Grant {
  const scopes = findLevel(catalog, {
    resource: grant.resource,
    level,
  })?.scopes;
  const scope =
    !scopes || scopes.includes(grant.scope)
      ? grant.scope
      : (scopes.at(-1) ?? grant.scope);
  return { ...grant, level, scope };
}

/** Области уровня, которые ещё не заняты другими правами того же ресурса. */
export function freeScopes(
  catalog: Catalog,
  grants: readonly Grant[],
  grant: Grant,
): Scope[] {
  const others = grants.filter(
    (other) =>
      other.resource === grant.resource && grantKey(other) !== grantKey(grant),
  );
  return (findLevel(catalog, grant)?.scopes ?? []).filter(
    (scope) => !others.some((other) => other.scope === scope),
  );
}

export type Requirement = { grant: Grant; resource: string; level: string };

/** Чего не хватает правам роли: в той же области или во всех. */
export function missingRequirements(
  catalog: Catalog,
  grants: readonly Grant[],
): Requirement[] {
  return grants.flatMap((grant) =>
    (findLevel(catalog, grant)?.requires ?? [])
      .filter(
        (required) =>
          !grants.some((held) => {
            const resource = findResource(catalog, held.resource);
            return (
              resource !== undefined &&
              held.resource === required.resource &&
              (held.scope === grant.scope || held.scope === 'ALL') &&
              levelIndex(resource, held.level) >=
                levelIndex(resource, required.level)
            );
          }),
      )
      .map(({ resource, level }) => ({ grant, resource, level })),
  );
}

export type GrantsDiff = {
  added: Grant[];
  changed: { from: Grant; to: Grant }[];
  removed: Grant[];
};

/** Что изменится по сравнению с сохранённой ролью. */
export function diffGrants(
  saved: readonly Grant[],
  draft: readonly Grant[],
): GrantsDiff {
  const before = new Map(saved.map((grant) => [grantKey(grant), grant]));
  const after = new Map(draft.map((grant) => [grantKey(grant), grant]));
  const changed = draft.flatMap((to) => {
    const from = before.get(grantKey(to));
    return from && from.level !== to.level ? [{ from, to }] : [];
  });
  return {
    added: draft.filter((grant) => !before.has(grantKey(grant))),
    changed,
    removed: saved.filter((grant) => !after.has(grantKey(grant))),
  };
}

/**
 * Права системной роли заданы в коде разрешениями: показываем их уровнями каталога.
 * Для каждой области берётся самый широкий уровень, все разрешения которого есть у роли.
 */
export function grantsFromPermissions(
  catalog: Catalog,
  permissions: readonly RolePermissionResponse[],
): Grant[] {
  const held = new Set(
    permissions.map(({ permission, scope }) => `${permission}:${scope}`),
  );
  return catalog.resources.flatMap((resource) => {
    const scopes = [...new Set(resource.levels.flatMap((l) => l.scopes))];
    return scopes.flatMap((scope) => {
      const level = resource.levels.findLast(
        (candidate) =>
          candidate.scopes.includes(scope) &&
          candidate.permissions.every((p) => held.has(`${p}:${scope}`)),
      );
      return level
        ? [{ resource: resource.code, level: level.code, scope }]
        : [];
    });
  });
}

export const toGrants = (grants: readonly RoleGrantResponse[]): Grant[] =>
  grants.map(({ resource, level, scope }) => ({ resource, level, scope }));
