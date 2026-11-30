import { Role } from '@prisma/client';
import { type Grant, P, type Permission, type Scope } from './permissions';

/**
 * Матрица доступа §6.2 плана. Меняется только через ревью: role-grants.spec.ts
 * сверяет её с таблицей из плана. При нескольких ролях права объединяются.
 */
const grant = (
  scope: Scope,
  ...permissions: readonly Permission[]
): readonly Grant[] => permissions.map((permission) => ({ permission, scope }));

/** Справочники без ставок читают все роли. */
const EVERYONE = grant('ALL', P.CATALOG_READ, P.EMPLOYEES_READ);

const OWN_PAY = grant('SELF', P.COMPENSATION_READ, P.ACCRUAL_READ);

const DIRECTORY_EDITOR = grant(
  'ALL',
  P.CATALOG_WRITE,
  P.EMPLOYEES_WRITE,
  P.REFERENCES_WRITE,
);

const MANAGEMENT = grant(
  'ALL',
  P.DEAL_READ,
  P.DEAL_WRITE,
  P.DEAL_FINANCE_READ,
  P.DEAL_TASK_READ,
  P.CONTRACT_READ,
  P.PROJECT_READ,
  P.PROJECT_FINANCE_READ,
  P.TASK_READ,
  P.TEAM_READ,
  P.WORKLOAD_READ,
  P.COMPENSATION_READ,
  P.COMPENSATION_WRITE,
  P.ACCRUAL_READ,
  P.INVOICE_READ,
  P.DIRECTIONS_MANAGE,
  P.AUDIT_READ,
  P.PERSONAL_DATA_EXPORT,
  P.PERSONAL_DATA_ERASE,
  P.USERS_MANAGE,
  P.PRIVILEGED_ROLES_GRANT,
);

export const ROLE_GRANTS: Readonly<Record<Role, readonly Grant[]>> = {
  [Role.CEO]: [...EVERYONE, ...MANAGEMENT],
  [Role.OPERATIONS_DIRECTOR]: [...EVERYONE, ...MANAGEMENT, ...DIRECTORY_EDITOR],
  /**
   * Технический администратор: без сделок, проектов и денег (решение ПМ, §19.1 №4).
   * Роли с доступом к деньгам не выдаёт (§19.1 №25).
   */
  [Role.ADMIN]: [
    ...EVERYONE,
    ...DIRECTORY_EDITOR,
    ...grant('ALL', P.USERS_MANAGE),
  ],
  [Role.SALES_HEAD]: [
    ...EVERYONE,
    ...OWN_PAY,
    ...grant(
      'ALL',
      P.DEAL_READ,
      P.DEAL_WRITE,
      P.DEAL_FINANCE_READ,
      P.DEAL_TASK_READ,
    ),
  ],
  [Role.SALES]: [
    ...EVERYONE,
    ...OWN_PAY,
    ...grant(
      'RESPONSIBLE',
      P.DEAL_READ,
      P.DEAL_WRITE,
      P.DEAL_FINANCE_READ,
      P.DEAL_TASK_READ,
    ),
  ],
  [Role.FINANCIER]: [
    ...EVERYONE,
    ...grant(
      'ALL',
      P.DEAL_READ,
      P.CONTRACT_READ,
      P.ACCRUAL_READ,
      P.INVOICE_READ,
    ),
  ],
  [Role.ACCOUNTANT]: [
    ...EVERYONE,
    ...grant(
      'ALL',
      P.DEAL_READ,
      P.CONTRACT_READ,
      P.CONTRACT_SIGN,
      P.ACCRUAL_READ,
      P.INVOICE_READ,
    ),
  ],
  [Role.TEAM_LEAD]: [
    ...EVERYONE,
    ...OWN_PAY,
    ...grant('TEAM', P.PROJECT_READ, P.TEAM_READ, P.WORKLOAD_READ, P.TASK_READ),
  ],
  [Role.OPERATIONS_MARKETER]: [
    ...EVERYONE,
    ...OWN_PAY,
    ...grant(
      'ASSIGNED',
      P.PROJECT_READ,
      P.TEAM_READ,
      P.WORKLOAD_READ,
      P.TASK_READ,
    ),
  ],
  [Role.PERFORMER]: [
    ...EVERYONE,
    ...OWN_PAY,
    ...grant('ASSIGNED', P.PROJECT_READ, P.TASK_READ),
  ],
  [Role.LAWYER]: [
    ...EVERYONE,
    ...grant('ALL', P.CONTRACT_READ, P.CONTRACT_APPROVE),
  ],
};
