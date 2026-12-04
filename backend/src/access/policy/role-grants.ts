import { Role } from '@prisma/client';
import { type Grant, P, type Permission, type Scope } from './permissions';

/**
 * Матрица доступа §6.2 плана (ТЗ №2). Меняется только через ревью: role-grants.spec.ts
 * сверяет её с таблицей из плана. Чего здесь нет, то запрещено. При нескольких ролях права
 * объединяются, но каждое действует только в своей области.
 */
const grant = (
  scope: Scope,
  ...permissions: readonly Permission[]
): readonly Grant[] => permissions.map((permission) => ({ permission, scope }));

/** Есть у каждой роли, кроме закрытых: справочники, каталог с ценами, ФИО и специализации. */
const BASIC = grant('ALL', P.REFERENCES_READ, P.CATALOG_READ, P.EMPLOYEES_READ);

/** Бизнес-роли: плюс задачи, которые пользователь поставил или получил. */
const BUSINESS = [
  ...BASIC,
  ...grant(
    'PARTICIPANT',
    P.DEAL_TASK_READ,
    P.TASK_READ,
    P.TASK_EXECUTE,
    P.TASK_REVIEW,
    P.TASK_CANCEL,
    P.TASK_DELETE,
  ),
];

/** Руководство видит всё, но меняет только то, что перечислено отдельно. */
const MANAGEMENT = [
  ...BASIC,
  ...grant(
    'ALL',
    P.CLIENT_MINIMAL_READ,
    P.CLIENT_REQUISITES_READ,
    P.CLIENT_READ,
    P.DEAL_READ,
    P.DEAL_AMOUNT_READ,
    P.DEAL_FINANCE_READ,
    P.DEAL_TASK_READ,
    P.CONTRACT_SCOPE_READ,
    P.CONTRACT_READ,
    P.PROJECT_READ,
    P.PROJECT_LINK_READ,
    P.PROJECT_SCOPE_READ,
    P.PROJECT_SCOPE_ALL_READ,
    P.PRELIMINARY_TEAM_READ,
    P.PROLONGATION_READ,
    P.PROJECT_FINANCE_READ,
    P.FINANCE_PARAMETERS_READ,
    P.TASK_READ,
    P.EVENT_READ,
    P.TEAM_READ,
    P.WORKLOAD_READ,
    P.COMPENSATION_READ,
    P.ACCRUAL_READ,
    P.ACCRUAL_BASIS_READ,
    P.INVOICE_READ,
    P.EMPLOYEES_CONTACTS_READ,
    P.EMPLOYEES_NOTES_READ,
    P.AUDIT_READ,
    P.ACCESS_LOG_READ,
  ),
  ...grant(
    'ALL',
    P.DEAL_REASSIGN,
    P.CONTRACT_APPROVE,
    P.CONTRACT_WRITE,
    P.DIRECTIONS_MANAGE,
    P.PERSONAL_DATA_EXPORT,
    P.PERSONAL_DATA_ERASE,
    P.USERS_MANAGE,
    P.USERS_MANAGE_MANAGEMENT,
  ),
];

/** До финансового ТЗ только просмотр. */
const FINANCE = [
  ...BUSINESS,
  ...grant(
    'ALL',
    P.CLIENT_MINIMAL_READ,
    P.CLIENT_REQUISITES_READ,
    P.DEAL_AMOUNT_READ,
    P.CONTRACT_SCOPE_READ,
    P.CONTRACT_READ,
    P.PROJECT_LINK_READ,
    P.ACCRUAL_READ,
    P.ACCRUAL_BASIS_READ,
    P.INVOICE_READ,
  ),
];

/** МОП и юрист: прав нет, пока не согласован их доступ (§19.1 №26). */
const CLOSED: readonly Grant[] = [];

export const ROLE_GRANTS: Readonly<Record<Role, readonly Grant[]>> = {
  [Role.CEO]: [
    ...MANAGEMENT,
    ...grant('ALL', P.TASK_CREATE, P.STRATEGY_SESSION_WRITE),
    ...grant(
      'PARTICIPANT',
      P.TASK_EXECUTE,
      P.TASK_REVIEW,
      P.TASK_CANCEL,
      P.TASK_DELETE,
    ),
  ],
  [Role.OPERATIONS_DIRECTOR]: [
    ...MANAGEMENT,
    ...grant('ALL', P.TASK_CREATE, P.TASK_REASSIGN),
    ...grant(
      'PARTICIPANT',
      P.TASK_EXECUTE,
      P.TASK_REVIEW,
      P.TASK_CANCEL,
      P.TASK_DELETE,
    ),
    ...grant(
      'ALL',
      P.PROJECT_CREATE,
      P.PROJECT_WRITE,
      P.PROJECT_TEAM_WRITE,
      P.PROJECT_HANDOVER,
      P.PROJECT_SCOPE_ASSIGN,
      P.PRELIMINARY_TEAM_WRITE,
    ),
    ...grant('RESPONSIBLE', P.PROJECT_PERIOD_WRITE),
    ...grant(
      'ALL',
      P.CATALOG_WRITE,
      P.EMPLOYEES_WRITE,
      P.REFERENCES_WRITE,
      P.COMPENSATION_WRITE,
    ),
  ],
  /** Только учётные записи и доступы: без справочников, сделок, проектов и денег. */
  [Role.ADMIN]: [
    ...BASIC,
    ...grant('ALL', P.USERS_MANAGE, P.USERS_MANAGE_STANDARD, P.ACCESS_LOG_READ),
  ],
  [Role.SALES_HEAD]: [
    ...BUSINESS,
    ...grant(
      'RESPONSIBLE',
      P.CLIENT_MINIMAL_READ,
      P.CLIENT_REQUISITES_READ,
      P.CLIENT_READ,
      P.CLIENT_WRITE,
      P.DEAL_READ,
      P.DEAL_AMOUNT_READ,
      P.DEAL_FINANCE_READ,
      P.DEAL_WRITE,
      P.CONTRACT_SCOPE_READ,
      P.CONTRACT_READ,
    ),
    ...grant('SELF', P.COMPENSATION_READ, P.ACCRUAL_READ, P.ACCRUAL_BASIS_READ),
  ],
  [Role.FINANCIER]: FINANCE,
  [Role.ACCOUNTANT]: [
    ...FINANCE,
    ...grant('ALL', P.CONTRACT_SIGN, P.CONTRACT_NUMBER_WRITE),
  ],
  [Role.TEAM_LEAD]: [
    ...BUSINESS,
    ...grant('ASSIGNED', P.TASK_CREATE, P.TASK_ASSIGN_MEMBERS),
    ...grant('ASSIGNED', P.EVENT_READ),
    ...grant('ALL', P.PROJECT_DISTRIBUTION_READ, P.PROJECT_TARGET_ASSIGN),
    ...grant('RESPONSIBLE', P.PROJECT_PERIOD_WRITE),
    ...grant(
      'ASSIGNED',
      P.PROJECT_LINK_READ,
      P.PROJECT_SCOPE_READ,
      P.PROJECT_SCOPE_ALL_READ,
      P.PROLONGATION_READ,
      P.PROLONGATION_WRITE,
    ),
    ...grant('ASSIGNED', P.CONTRACT_SCOPE_READ),
    ...grant(
      'ASSIGNED',
      P.CLIENT_MINIMAL_READ,
      P.CLIENT_READ,
      P.PROJECT_READ,
      P.TASK_READ,
    ),
    ...grant('TEAM', P.TEAM_READ, P.WORKLOAD_READ, P.EMPLOYEES_CONTACTS_READ),
  ],
  [Role.OPERATIONS_MARKETER]: [
    ...BUSINESS,
    ...grant('ASSIGNED', P.TASK_CREATE, P.TASK_ASSIGN_MARKETING),
    ...grant('ASSIGNED', P.EVENT_READ),
    ...grant('ASSIGNED', P.STRATEGY_SESSION_WRITE),
    ...grant('RESPONSIBLE', P.PROJECT_PERIOD_WRITE),
    ...grant(
      'ASSIGNED',
      P.PROJECT_LINK_READ,
      P.PROJECT_SCOPE_READ,
      P.PROJECT_SCOPE_ALL_READ,
      P.PROLONGATION_READ,
      P.PROLONGATION_WRITE,
    ),
    ...grant('ASSIGNED', P.CONTRACT_SCOPE_READ),
    ...grant(
      'ASSIGNED',
      P.CLIENT_MINIMAL_READ,
      P.CLIENT_READ,
      P.PROJECT_READ,
      P.TASK_READ,
      P.TEAM_READ,
      P.EMPLOYEES_CONTACTS_READ,
    ),
  ],
  [Role.PERFORMER]: [
    ...BUSINESS,
    ...grant('PARTICIPANT', P.EVENT_READ),
    ...grant('ASSIGNED', P.TASK_CREATE, P.TASK_ASSIGN_BY_PROJECT_ROLE),
    ...grant('ASSIGNED', P.PROJECT_LINK_READ, P.PROJECT_SCOPE_READ),
    ...grant('ASSIGNED', P.CONTRACT_SCOPE_READ),
    ...grant('ASSIGNED', P.CLIENT_MINIMAL_READ, P.PROJECT_READ, P.TEAM_READ),
    ...grant('SELF', P.ACCRUAL_READ),
  ],
  [Role.SALES]: CLOSED,
  [Role.LAWYER]: CLOSED,
};
