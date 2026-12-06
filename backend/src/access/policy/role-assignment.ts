import { DomainError } from '../../platform/errors/domain-error';
import type { Grant } from './permissions';
import {
  type RoleDefinition,
  needsDirections,
  permissionsOf,
} from './role-definition';

/**
 * Выданная роль так, как её видит AccessContext: права и направления, где они действуют.
 * Кода роли здесь нет: по нему нельзя написать ветку «если CEO» (ADR-26).
 */
export interface RoleAssignment {
  readonly roleId: string;
  /** Название на момент запроса: например, в каком качестве согласован договор. */
  readonly roleName: string;
  readonly grants: readonly Grant[];
  /**
   * Направления, в которых действуют права: null — во всех. Пустой список — ни в одном:
   * роль без обязательных направлений не даёт прав, даже на свои задачи.
   */
  readonly directionIds: readonly string[] | null;
}

/** Роль у пользователя: строки user_roles и user_role_directions. */
export interface HeldRole {
  readonly role: RoleDefinition;
  /** Направления, выбранные при выдаче. Нужны только ролям с режимом ON_ASSIGNMENT. */
  readonly directionIds: readonly string[];
}

/** Ссылка на роль для журнала и ответов: в каком качестве действовал пользователь. */
export interface RoleRef {
  readonly id: string;
  readonly name: string;
}

export function toAssignment(held: HeldRole): RoleAssignment {
  return {
    roleId: held.role.id,
    roleName: held.role.name,
    grants: permissionsOf(held.role),
    directionIds: directionsOf(held),
  };
}

/**
 * Где действует выданная роль: null — во всех направлениях, у FIXED — направления роли,
 * у ON_ASSIGNMENT — выбранные при выдаче.
 */
export function directionsOf({
  role,
  directionIds: assigned,
}: HeldRole): readonly string[] | null {
  switch (role.directionMode) {
    case 'ALL':
      return null;
    case 'FIXED':
      return role.directionIds;
    case 'ON_ASSIGNMENT':
      return assigned;
  }
}

/** Направления указывают тем и только тем ролям, у которых их выбирают при выдаче. */
export function assertDirectionsFit(held: readonly HeldRole[]): void {
  for (const { role, directionIds } of held) {
    const details = { roleId: role.id, role: role.name };
    if (needsDirections(role) && directionIds.length === 0) {
      throw new DomainError('ROLE_DIRECTIONS_REQUIRED', details);
    }
    if (!needsDirections(role) && directionIds.length > 0) {
      throw new DomainError('ROLE_DIRECTIONS_NOT_ALLOWED', details);
    }
  }
}
