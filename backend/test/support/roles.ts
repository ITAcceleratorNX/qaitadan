/**
 * Коды системных ролей и ролей по умолчанию: их создаёт базовая миграция. Роли настраивают
 * в CRM (ADR-26), поэтому в коде приложения таких констант нет — только в тестах.
 */
export const Role = {
  ADMIN: 'ADMIN',
  CEO: 'CEO',
  OPERATIONS_DIRECTOR: 'OPERATIONS_DIRECTOR',
  SALES_HEAD: 'SALES_HEAD',
  SALES: 'SALES',
  OPERATIONS_MARKETER: 'OPERATIONS_MARKETER',
  TEAM_LEAD: 'TEAM_LEAD',
  PERFORMER: 'PERFORMER',
  FINANCIER: 'FINANCIER',
  ACCOUNTANT: 'ACCOUNTANT',
  LAWYER: 'LAWYER',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const ROLES: readonly Role[] = Object.values(Role);

/** Роли с режимом направлений ON_ASSIGNMENT: направления выбирают при выдаче. */
const ROLES_WITH_DIRECTIONS: ReadonlySet<Role> = new Set<Role>([
  Role.SALES_HEAD,
  Role.OPERATIONS_MARKETER,
  Role.TEAM_LEAD,
  Role.PERFORMER,
]);

export function needsDirections(role: Role): boolean {
  return ROLES_WITH_DIRECTIONS.has(role);
}

/** Роли в архиве: выдать нельзя, у кого есть — сохраняется. */
export const ARCHIVED_ROLES: readonly Role[] = [Role.SALES, Role.LAWYER];
