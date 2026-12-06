import { DomainError } from '../../platform/errors/domain-error';
import type { ErrorCode } from '../../platform/errors/error-catalog';
import {
  type ResourceGrant,
  findLevel,
  missingRequirements,
} from './access-catalog';
import { type AccountLevel, LEVELS, roleLevel } from './account-level';
import type { Scope } from './permissions';
import type { DirectionMode, RoleDefinition } from './role-definition';

/** Роль так, как её настраивают в CRM: всё, кроме кода и признаков системной и архива. */
export interface RoleDraft {
  readonly name: string;
  readonly description: string;
  readonly directionMode: DirectionMode;
  /** Только у режима FIXED. */
  readonly directionIds: readonly string[];
  readonly grants: readonly ResourceGrant[];
}

/** Почему роль нельзя сохранить: код ошибки API и подробности. */
export interface RoleProblem {
  readonly code: ErrorCode;
  readonly details: Readonly<Record<string, unknown>>;
}

export interface GrantChange {
  readonly resource: string;
  readonly scope: Scope;
  readonly from: string;
  readonly to: string;
}

/** Что изменится при сохранении роли (§2 и §5.4 плана ролей). */
export interface RoleDiff {
  /** from = null — роль создаётся. */
  readonly level: {
    readonly from: AccountLevel | null;
    readonly to: AccountLevel;
  };
  /** У скольких людей роль, включая отключённых: их доступ изменится сразу. */
  readonly holders: number;
  readonly grants: {
    readonly added: readonly ResourceGrant[];
    readonly changed: readonly GrantChange[];
    readonly removed: readonly ResourceGrant[];
  };
  readonly directionMode: {
    readonly from: DirectionMode | null;
    readonly to: DirectionMode;
  };
  readonly directions: {
    readonly added: readonly string[];
    readonly removed: readonly string[];
  };
  /** Пусто — роль можно сохранить. Сохранение отклоняет первую из них. */
  readonly problems: readonly RoleProblem[];
}

/**
 * Предпросмотр и сохранение считают одной функцией (§5.4 плана ролей): что показали
 * в окне «Что изменится», то и проверит сохранение. before = null — новая роль.
 * Системные роли сюда не попадают: их не меняют (ROLE_SYSTEM_READONLY).
 */
export function diffRole(
  before: RoleDefinition | null,
  after: RoleDraft,
  holders: number,
): RoleDiff {
  const known = after.grants.filter(isInCatalog);
  const level = {
    from: before && roleLevel(before),
    to: roleLevel({ isSystem: false, grants: known }),
  };
  const directionMode = {
    from: before?.directionMode ?? null,
    to: after.directionMode,
  };
  return {
    level,
    holders,
    grants: compareGrants(before?.grants ?? [], after.grants),
    directionMode,
    directions: {
      added: without(after.directionIds, before?.directionIds ?? []),
      removed: without(before?.directionIds ?? [], after.directionIds),
    },
    problems: [
      ...catalogProblems(after.grants),
      ...missingRequirements(known).map(({ grant, required }) =>
        problem('ROLE_REQUIRES_RESOURCE', {
          ...grant,
          requiredResource: required.resource,
          requiredLevel: required.level,
        }),
      ),
      ...directionProblems(after),
      ...holderProblems(level, directionMode, holders),
    ],
  };
}

/** Сохранение отклоняет роль с первой проблемой предпросмотра. */
export function assertRoleValid({ problems: [first] }: RoleDiff): void {
  if (first) throw new DomainError(first.code, first.details);
}

function isInCatalog({ resource, level, scope }: ResourceGrant): boolean {
  return findLevel(resource, level)?.scopes.includes(scope) === true;
}

function catalogProblems(grants: readonly ResourceGrant[]): RoleProblem[] {
  return grants.flatMap((grant) => {
    const level = findLevel(grant.resource, grant.level);
    if (!level) {
      const { resource, level: code } = grant;
      return [problem('ROLE_RESOURCE_UNKNOWN', { resource, level: code })];
    }
    return level.scopes.includes(grant.scope)
      ? []
      : [
          problem('ROLE_SCOPE_NOT_ALLOWED', {
            ...grant,
            allowed: level.scopes,
          }),
        ];
  });
}

function directionProblems({
  directionMode,
  directionIds,
}: RoleDraft): RoleProblem[] {
  const fixed = directionMode === 'FIXED';
  return fixed === directionIds.length > 0
    ? []
    : [problem('ROLE_DIRECTIONS_INVALID', { directionMode })];
}

/**
 * Держателям роли нельзя повысить уровень (решение ПМ №34): пароль и сессии пришлось бы
 * сбросить всем сразу (SEC-15). Режим направлений тоже не меняется: выбранные при выдаче
 * направления потеряли бы смысл или, наоборот, понадобились бы всем сразу.
 */
function holderProblems(
  level: RoleDiff['level'],
  directionMode: RoleDiff['directionMode'],
  holders: number,
): RoleProblem[] {
  if (holders === 0) return [];
  const problems: RoleProblem[] = [];
  if (level.from && LEVELS.indexOf(level.to) > LEVELS.indexOf(level.from)) {
    problems.push(
      problem('ROLE_LEVEL_RAISE_HAS_HOLDERS', { ...level, holders }),
    );
  }
  if (directionMode.from && directionMode.from !== directionMode.to) {
    problems.push(
      problem('ROLE_DIRECTION_MODE_HAS_HOLDERS', { ...directionMode, holders }),
    );
  }
  return problems;
}

function compareGrants(
  before: readonly ResourceGrant[],
  after: readonly ResourceGrant[],
): RoleDiff['grants'] {
  const find = (
    rows: readonly ResourceGrant[],
    { resource, scope }: ResourceGrant,
  ) => rows.find((row) => row.resource === resource && row.scope === scope);
  return {
    added: after.filter((grant) => !find(before, grant)),
    changed: after.flatMap((grant) => {
      const old = find(before, grant);
      return old && old.level !== grant.level
        ? [
            {
              resource: grant.resource,
              scope: grant.scope,
              from: old.level,
              to: grant.level,
            },
          ]
        : [];
    }),
    removed: before.filter((grant) => !find(after, grant)),
  };
}

function without(
  ids: readonly string[],
  excluded: readonly string[],
): string[] {
  return ids.filter((id) => !excluded.includes(id));
}

function problem(
  code: ErrorCode,
  details: Readonly<Record<string, unknown>>,
): RoleProblem {
  return { code, details };
}
