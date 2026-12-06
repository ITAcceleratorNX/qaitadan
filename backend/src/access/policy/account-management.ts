import { DomainError } from '../../platform/errors/domain-error';
import type { ErrorCode } from '../../platform/errors/error-catalog';
import type { AccessContext } from './access-context';
import { type AccountLevel, accountLevel } from './account-level';
import { P, type Permission } from './permissions';
import type { RoleDefinition } from './role-definition';

interface LevelRule {
  /** Кто управляет уровнем через API; null — никто, только команда на сервере. */
  readonly permission: Permission | null;
  /** Отказ называет того, кто может выполнить действие. */
  readonly denied: ErrorCode;
}

const RULES: Readonly<Record<AccountLevel, LevelRule>> = {
  STANDARD: {
    permission: P.USERS_MANAGE_STANDARD,
    denied: 'STANDARD_ACCOUNT_FORBIDDEN',
  },
  MANAGEMENT: {
    permission: P.USERS_MANAGE_MANAGEMENT,
    denied: 'MANAGEMENT_ACCOUNT_FORBIDDEN',
  },
  SERVER: { permission: null, denied: 'SERVER_ACCOUNT_FORBIDDEN' },
};

type ManagedRole = Pick<
  RoleDefinition,
  'id' | 'isActive' | 'isSystem' | 'grants'
>;

/** Учитываются старые и новые роли: иначе защищённую роль можно было бы просто снять. */
function levelOfChange(
  before: readonly ManagedRole[],
  after: readonly ManagedRole[],
): AccountLevel {
  return accountLevel([...before, ...after]);
}

/** Роль в архиве нельзя выдать заново; у кого она есть, тот её сохраняет или снимает. */
function assertNoArchivedRoleGranted(
  before: readonly ManagedRole[],
  after: readonly ManagedRole[],
): void {
  const held = new Set(before.map(({ id }) => id));
  if (after.some((role) => !role.isActive && !held.has(role.id))) {
    throw new DomainError('ROLE_ARCHIVED');
  }
}

/**
 * Может ли пользователь заменить роли before на after. Для действий без смены ролей
 * (сброс пароля, отключение) передаётся один и тот же набор.
 */
export function assertCanManageAccount(
  access: AccessContext,
  before: readonly ManagedRole[],
  after: readonly ManagedRole[],
): void {
  assertNoArchivedRoleGranted(before, after);
  const { permission, denied } = RULES[levelOfChange(before, after)];
  if (!permission || !access.can(permission)) throw new DomainError(denied);
}

/** Команда на сервере управляет только тем, чем нельзя управлять через API. */
export function assertServerCanManageAccount(
  before: readonly ManagedRole[],
  after: readonly ManagedRole[],
): void {
  assertNoArchivedRoleGranted(before, after);
  if (levelOfChange(before, after) !== 'SERVER') {
    throw new DomainError('ACCOUNT_MANAGED_IN_APP');
  }
}
