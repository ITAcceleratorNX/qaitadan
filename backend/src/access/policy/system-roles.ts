import { type Grant, P, type Permission, type Scope } from './permissions';

/**
 * Системные роли (ADR-26, §3.3 плана настраиваемых ролей): Администратор, CEO и
 * Операционный директор. Они есть в таблице roles с is_system = true, но их права заданы
 * здесь, а не в role_grants: через CRM их не изменить и не выдать. Учётными записями с ними
 * управляют только команды create-user и manage-user. Права остальных ролей — в базе.
 *
 * Меняется только через ревью: system-roles.spec.ts сверяет права с таблицей §6.2 плана.
 */
export const SYSTEM_ROLE_CODES = [
  'ADMIN',
  'CEO',
  'OPERATIONS_DIRECTOR',
] as const;

export type SystemRoleCode = (typeof SYSTEM_ROLE_CODES)[number];

const grant = (
  scope: Scope,
  ...permissions: readonly Permission[]
): readonly Grant[] => permissions.map((permission) => ({ permission, scope }));

/** Справочники, каталог с ценами, ФИО и специализации. */
const BASIC = grant('ALL', P.REFERENCES_READ, P.CATALOG_READ, P.EMPLOYEES_READ);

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
    P.DOCUMENT_TEMPLATES_READ,
    P.PROJECT_READ,
    P.PROJECT_LINK_READ,
    P.PROJECT_SCOPE_READ,
    P.PROJECT_SCOPE_ALL_READ,
    P.PRELIMINARY_TEAM_READ,
    P.PROLONGATION_READ,
    P.PROJECT_QUALITY_READ,
    P.ANALYTICS_READ,
    P.PROJECT_FINANCE_READ,
    P.FINANCE_PARAMETERS_READ,
    P.TASK_READ,
    P.EVENT_READ,
    P.TEAM_READ,
    P.WORKLOAD_READ,
    P.COMPENSATION_READ,
    P.BASE_RATES_READ,
    P.ACCRUAL_READ,
    P.ACCRUAL_BASIS_READ,
    P.ACCRUAL_CALCULATE,
    P.ACCRUAL_STATEMENT_SUBMIT,
    P.FINANCE_CALENDAR_READ,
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
    P.ROLES_READ,
    P.ROLES_MANAGE,
  ),
  ...grant(
    'PARTICIPANT',
    P.TASK_EXECUTE,
    P.TASK_REVIEW,
    P.TASK_CANCEL,
    P.TASK_DELETE,
  ),
];

export const SYSTEM_ROLE_GRANTS: Readonly<
  Record<SystemRoleCode, readonly Grant[]>
> = {
  CEO: [
    ...MANAGEMENT,
    ...grant('ALL', P.BASE_RATES_WRITE),
    ...grant('ALL', P.FINANCE_PARAMETERS_WRITE, P.FINANCE_PARAMETERS_ACTIVATE),
    ...grant('ALL', P.FINANCE_CALENDAR_WRITE),
    ...grant('ALL', P.TASK_CREATE, P.STRATEGY_SESSION_WRITE),
  ],
  OPERATIONS_DIRECTOR: [
    ...MANAGEMENT,
    ...grant('ALL', P.TASK_CREATE, P.TASK_REASSIGN),
    ...grant(
      'ALL',
      P.PROJECT_CREATE,
      P.PROJECT_WRITE,
      P.PROJECT_TEAM_WRITE,
      P.PROJECT_QUALITY_WRITE,
      P.PROJECT_HANDOVER,
      P.PROJECT_SCOPE_ASSIGN,
      P.PRELIMINARY_TEAM_WRITE,
    ),
    // Опер. директор ведёт периоды всех проектов, в том числе данные периода AdWave
    ...grant('ALL', P.PROJECT_PERIOD_WRITE),
    ...grant(
      'ALL',
      P.CATALOG_WRITE,
      P.EMPLOYEES_WRITE,
      P.REFERENCES_WRITE,
      P.COMPENSATION_WRITE,
    ),
  ],
  /** Только учётные записи и доступы: без справочников, сделок, проектов и денег. */
  ADMIN: [
    ...BASIC,
    ...grant(
      'ALL',
      P.USERS_MANAGE,
      P.USERS_MANAGE_STANDARD,
      P.ROLES_READ,
      P.ACCESS_LOG_READ,
    ),
  ],
};

export function isSystemRoleCode(code: string | null): code is SystemRoleCode {
  return SYSTEM_ROLE_CODES.some((known) => known === code);
}

/** Права системной роли по коду; роль, которой здесь нет, прав не даёт. */
export function systemRoleGrants(code: string | null): readonly Grant[] {
  return isSystemRoleCode(code) ? SYSTEM_ROLE_GRANTS[code] : [];
}
