import { Role } from '@prisma/client';
import { DomainError } from '../../platform/errors/domain-error';

/**
 * Роли, вместе с которыми выдают направления (§19.1 №28 плана). Остальные работают
 * со всеми направлениями, а администратору и закрытым ролям направления не нужны.
 */
const ROLES_WITH_DIRECTIONS: ReadonlySet<Role> = new Set<Role>([
  Role.SALES_HEAD,
  Role.TEAM_LEAD,
  Role.OPERATIONS_MARKETER,
  Role.PERFORMER,
]);

export function needsDirections(role: Role): boolean {
  return ROLES_WITH_DIRECTIONS.has(role);
}

/** Выданная роль. directionIds: null — у роли направлений не бывает, она действует везде. */
export interface RoleAssignment {
  readonly role: Role;
  readonly directionIds: readonly string[] | null;
}

export function roleCodes(assignments: readonly RoleAssignment[]): Role[] {
  return assignments.map(({ role }) => role);
}

/** Направления указывают тем и только тем ролям, которым они нужны. */
export function assertDirectionsFit(
  assignments: readonly RoleAssignment[],
): void {
  for (const { role, directionIds } of assignments) {
    const hasDirections = directionIds !== null && directionIds.length > 0;
    if (needsDirections(role) && !hasDirections) {
      throw new DomainError('ROLE_DIRECTIONS_REQUIRED', { role });
    }
    if (!needsDirections(role) && hasDirections) {
      throw new DomainError('ROLE_DIRECTIONS_NOT_ALLOWED', { role });
    }
  }
}
