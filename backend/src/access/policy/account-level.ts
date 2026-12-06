import { isSensitiveGrant } from './access-catalog';
import type { RoleDefinition } from './role-definition';

/** Уровни от обычного к самому строгому. Кто управляет каждым — account-management.ts. */
export const LEVELS = ['STANDARD', 'MANAGEMENT', 'SERVER'] as const;

export type AccountLevel = (typeof LEVELS)[number];

/** В списке ролей: CLOSED — роль в архиве, выдать её нельзя, снять можно. */
export type RoleLevel = AccountLevel | 'CLOSED';

type LevelSource = Pick<RoleDefinition, 'isSystem' | 'grants'>;

/**
 * Уровень роли вычисляется, а не задаётся (§3.5 плана ролей): системная — SERVER; есть
 * чувствительное право на чужие записи (деньги, маржа, ставки, личные данные, изменения
 * справочников) — MANAGEMENT; иначе STANDARD. Свои данные (SELF) уровень не повышают.
 */
export function roleLevel(role: LevelSource): AccountLevel {
  if (role.isSystem) return 'SERVER';
  return role.grants.some(isSensitiveGrant) ? 'MANAGEMENT' : 'STANDARD';
}

/** Самый строгий уровень из ролей; без ролей — STANDARD. Архивные роли тоже считаются. */
export function accountLevel(roles: readonly LevelSource[]): AccountLevel {
  const held = new Set(roles.map(roleLevel));
  return LEVELS.findLast((level) => held.has(level)) ?? 'STANDARD';
}

/**
 * Уровень учётной записи повышается. Её пароль мог знать тот, кто управлял ею раньше:
 * администратор, а на уровне MANAGEMENT — CEO и опер. директор (SEC-15).
 */
export function isLevelRaised(
  before: readonly LevelSource[],
  after: readonly LevelSource[],
): boolean {
  return (
    LEVELS.indexOf(accountLevel(after)) > LEVELS.indexOf(accountLevel(before))
  );
}
