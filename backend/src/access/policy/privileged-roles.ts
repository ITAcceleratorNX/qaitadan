import type { Role } from '@prisma/client';
import type { AccessContext } from './access-context';
import { P, type Permission } from './permissions';
import { ROLE_GRANTS } from './role-grants';

/**
 * Разрешения, которые с областью ALL открывают деньги всего агентства: суммы сделок
 * и договоров, маржу, оклады, начисления, счета, значения из журнала изменений.
 *
 * Право выдавать такие роли тоже здесь: иначе доступ к деньгам можно получить в два шага.
 */
const MONEY_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  P.DEAL_READ,
  P.DEAL_FINANCE_READ,
  P.CONTRACT_READ,
  P.PROJECT_FINANCE_READ,
  P.COMPENSATION_READ,
  P.COMPENSATION_WRITE,
  P.ACCRUAL_READ,
  P.INVOICE_READ,
  P.AUDIT_READ,
  P.PRIVILEGED_ROLES_GRANT,
]);

/**
 * Роль с доступом к деньгам агентства (§19.1 №25). Определяется по матрице прав, а не
 * отдельным списком: если права роли изменятся, её защита изменится сама.
 * Узкие области (SELF, RESPONSIBLE…) чужие деньги не открывают.
 */
export function isPrivilegedRole(role: Role): boolean {
  return ROLE_GRANTS[role].some(
    ({ permission, scope }) =>
      scope === 'ALL' && MONEY_PERMISSIONS.has(permission),
  );
}

/**
 * Можно ли заменить роли before на after. Проверяются оба набора: без особого права нельзя
 * ни выдать роль с доступом к деньгам, ни изменить учётную запись, у которой она уже есть.
 */
export function canChangeRoles(
  access: AccessContext,
  before: readonly Role[],
  after: readonly Role[],
): boolean {
  return (
    access.can(P.PRIVILEGED_ROLES_GRANT) ||
    ![...before, ...after].some(isPrivilegedRole)
  );
}
