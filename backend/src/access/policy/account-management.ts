import type { Role } from '@prisma/client';
import { DomainError } from '../../platform/errors/domain-error';
import type { ErrorCode } from '../../platform/errors/error-catalog';
import type { AccessContext } from './access-context';
import { type AccountLevel, accountLevel, isClosedRole } from './account-level';
import { P, type Permission } from './permissions';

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

/** Учитываются старые и новые роли: иначе защищённую роль можно было бы просто снять. */
function levelOfChange(
  before: readonly Role[],
  after: readonly Role[],
): AccountLevel {
  return accountLevel([...before, ...after]);
}

function assertNoClosedRoleGranted(
  before: readonly Role[],
  after: readonly Role[],
): void {
  if (after.some((role) => isClosedRole(role) && !before.includes(role))) {
    throw new DomainError('ROLE_CLOSED');
  }
}

/**
 * Может ли пользователь заменить роли before на after. Для действий без смены ролей
 * (сброс пароля, отключение) передаётся один и тот же набор.
 */
export function assertCanManageAccount(
  access: AccessContext,
  before: readonly Role[],
  after: readonly Role[],
): void {
  assertNoClosedRoleGranted(before, after);
  const { permission, denied } = RULES[levelOfChange(before, after)];
  if (!permission || !access.can(permission)) throw new DomainError(denied);
}

/** Команда на сервере управляет только тем, чем нельзя управлять через API. */
export function assertServerCanManageAccount(
  before: readonly Role[],
  after: readonly Role[],
): void {
  assertNoClosedRoleGranted(before, after);
  if (levelOfChange(before, after) !== 'SERVER') {
    throw new DomainError('ACCOUNT_MANAGED_IN_APP');
  }
}
