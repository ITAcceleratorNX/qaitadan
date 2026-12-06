import { ERRORS } from '../../platform/errors/error-catalog';
import { ACCESS_CATALOG, ACCESS_SECTIONS } from '../policy/access-catalog';
import { roleLevel } from '../policy/account-level';
import { SCOPE_LABELS } from '../policy/permissions';
import {
  DIRECTION_MODE_LABELS,
  permissionsOf,
} from '../policy/role-definition';
import type { RoleDiff } from '../policy/role-draft';
import type { RoleRecord } from './role-directory';

const labels = <T extends string>(names: Readonly<Record<T, string>>) =>
  Object.entries<string>(names).map(([code, name]) => ({ code, name }));

/** GET /access-catalog: каталог меняется только с кодом, поэтому считается один раз. */
export const ACCESS_CATALOG_VIEW = {
  sections: labels(ACCESS_SECTIONS),
  resources: ACCESS_CATALOG.map(({ code, section, name, levels }) => ({
    code,
    section,
    name,
    levels: levels.map((level) => ({
      code: level.code,
      name: level.name,
      permissions: [...level.permissions],
      scopes: [...level.scopes],
      sensitive: level.sensitive,
      requires: level.requires.map(({ resource, level: required }) => ({
        resource,
        level: required,
      })),
    })),
  })),
  scopes: labels(SCOPE_LABELS),
  directionModes: labels(DIRECTION_MODE_LABELS),
};

export function toRoleSummary(role: RoleRecord) {
  return {
    id: role.id,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    isActive: role.isActive,
    directionMode: role.directionMode,
    level: roleLevel(role),
    holders: role.holders,
    version: role.version,
  };
}

/** Роль целиком: по ответу видно, что она разрешает на самом деле (§12 плана ролей). */
export function toRoleView(role: RoleRecord) {
  return {
    ...toRoleSummary(role),
    directionIds: [...role.directionIds],
    grants: role.grants.map(({ resource, level, scope }) => ({
      resource,
      level,
      scope,
    })),
    permissions: permissionsOf(role).map(({ permission, scope }) => ({
      permission,
      scope,
    })),
  };
}

export function toDiffView(diff: RoleDiff) {
  return {
    ...diff,
    problems: diff.problems.map(({ code, details }) => ({
      code,
      message: ERRORS[code].message,
      details,
    })),
  };
}
