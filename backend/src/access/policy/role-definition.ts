import { type ResourceGrant, expandGrants } from './access-catalog';
import type { Grant } from './permissions';
import { systemRoleGrants } from './system-roles';

/** Где действует роль (§3.4 плана настраиваемых ролей). */
export const DIRECTION_MODES = ['ALL', 'FIXED', 'ON_ASSIGNMENT'] as const;

export type DirectionMode = (typeof DIRECTION_MODES)[number];

export const DIRECTION_MODE_LABELS: Readonly<Record<DirectionMode, string>> = {
  ALL: 'Во всех направлениях',
  FIXED: 'Направления заданы в роли',
  ON_ASSIGNMENT: 'Направления выбирают при выдаче',
};

/** Код роли: как CHECK ck_roles_code и колонка roles.code. */
export const ROLE_CODE = /^[A-Z][A-Z0-9_]*$/;
export const MAX_ROLE_CODE_LENGTH = 50;

/** Роль CRM из таблицы roles: права и направления (ADR-26, §3.2 плана ролей). */
export interface RoleDefinition {
  readonly id: string;
  /**
   * Только у системных ролей и ролей по умолчанию: для миграций, seed, тестов и CLI.
   * Решения по коду роли не принимаются (ADR-26): для этого есть права.
   */
  readonly code: string | null;
  readonly name: string;
  readonly description: string;
  /** Администратор, CEO, Опер. директор: права в коде, через CRM не меняются. */
  readonly isSystem: boolean;
  /** Архивную роль нельзя выдать. У кого она есть, у того действует, пока её не снимут. */
  readonly isActive: boolean;
  readonly directionMode: DirectionMode;
  /** Направления роли с режимом FIXED. */
  readonly directionIds: readonly string[];
  /** Строки role_grants; у системной роли их нет. */
  readonly grants: readonly ResourceGrant[];
}

/** Права роли: у системной — из кода, у остальных — уровни каталога по строкам role_grants. */
export function permissionsOf(role: RoleDefinition): readonly Grant[] {
  return role.isSystem
    ? systemRoleGrants(role.code)
    : expandGrants(role.grants);
}

/** Направления роли выбирают при её выдаче. */
export function needsDirections(
  role: Pick<RoleDefinition, 'directionMode'>,
): boolean {
  return role.directionMode === 'ON_ASSIGNMENT';
}
