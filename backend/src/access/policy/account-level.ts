import { Role } from '@prisma/client';

/** Уровни от обычного к самому строгому. Кто управляет каждым — account-management.ts. */
export const LEVELS = ['STANDARD', 'MANAGEMENT', 'SERVER'] as const;

export type AccountLevel = (typeof LEVELS)[number];

/** CLOSED — роль нельзя выдать, пока не согласован её доступ; снять можно. */
export type RoleLevel = AccountLevel | 'CLOSED';

/**
 * Уровень каждой роли (§6.1 плана, §19.1 №27). Задан явно, а не выведен из матрицы:
 * так РОП защищён, хотя видит только свои сделки. account-level.spec.ts не пропустит
 * в STANDARD роль, которая открывает чужие деньги или управление учётными записями.
 */
export const ROLE_LEVELS: Readonly<Record<Role, RoleLevel>> = {
  [Role.ADMIN]: 'SERVER',
  [Role.CEO]: 'SERVER',
  [Role.OPERATIONS_DIRECTOR]: 'SERVER',
  [Role.SALES_HEAD]: 'MANAGEMENT',
  [Role.FINANCIER]: 'MANAGEMENT',
  [Role.ACCOUNTANT]: 'MANAGEMENT',
  [Role.TEAM_LEAD]: 'STANDARD',
  [Role.OPERATIONS_MARKETER]: 'STANDARD',
  [Role.PERFORMER]: 'STANDARD',
  [Role.SALES]: 'CLOSED',
  [Role.LAWYER]: 'CLOSED',
};

export function isClosedRole(role: Role): boolean {
  return ROLE_LEVELS[role] === 'CLOSED';
}

/** Самый строгий уровень из ролей. Без ролей и с одними закрытыми ролями — STANDARD. */
export function accountLevel(roles: readonly Role[]): AccountLevel {
  const held = new Set<RoleLevel>(roles.map((role) => ROLE_LEVELS[role]));
  return LEVELS.findLast((level) => held.has(level)) ?? 'STANDARD';
}

/**
 * Уровень учётной записи повышается. Её пароль мог знать тот, кто управлял ею раньше:
 * администратор, а на уровне MANAGEMENT — CEO и опер. директор (SEC-15).
 */
export function isLevelRaised(
  before: readonly Role[],
  after: readonly Role[],
): boolean {
  return (
    LEVELS.indexOf(accountLevel(after)) > LEVELS.indexOf(accountLevel(before))
  );
}
