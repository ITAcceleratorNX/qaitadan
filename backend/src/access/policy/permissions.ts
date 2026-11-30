/**
 * Каталог разрешений (§6.1 плана, ADR-7). Какая роль что получает — role-grants.ts.
 * Права разных ресурсов не пересекаются: deal.finance.read не даёт project.finance.read.
 */
export const P = {
  DEAL_READ: 'deal.read',
  DEAL_WRITE: 'deal.write',
  /** Себестоимость и маржа сделки. */
  DEAL_FINANCE_READ: 'deal.finance.read',
  /** Задачи, привязанные к сделкам. */
  DEAL_TASK_READ: 'deal.task.read',
  CONTRACT_READ: 'contract.read',
  CONTRACT_SIGN: 'contract.sign',
  /** Решение юриста по версии договора. */
  CONTRACT_APPROVE: 'contract.approve',
  PROJECT_READ: 'project.read',
  /** Маржа проекта. */
  PROJECT_FINANCE_READ: 'project.finance.read',
  /** Задачи, привязанные к проектам. */
  TASK_READ: 'task.read',
  TEAM_READ: 'team.read',
  WORKLOAD_READ: 'workload.read',
  /** Оклады, ставки и условия оплаты. */
  COMPENSATION_READ: 'compensation.read',
  COMPENSATION_WRITE: 'compensation.write',
  ACCRUAL_READ: 'accrual.read',
  /** Счета, оплаты и график платежей клиентов. */
  INVOICE_READ: 'invoice.read',
  CATALOG_READ: 'catalog.read',
  CATALOG_WRITE: 'catalog.write',
  /** Справочник сотрудников без ставок: для них есть compensation.*. */
  EMPLOYEES_READ: 'employees.read',
  EMPLOYEES_WRITE: 'employees.write',
  /** Единицы работ, причины отказа, шкала сложности. */
  REFERENCES_WRITE: 'references.write',
  DIRECTIONS_MANAGE: 'directions.manage',
  USERS_MANAGE: 'users.manage',
  /** Выдавать и снимать роли с доступом к деньгам (privileged-roles.ts). */
  PRIVILEGED_ROLES_GRANT: 'users.grant_privileged',
  /** В журнале есть старые и новые значения, в том числе финансовые. */
  AUDIT_READ: 'audit.read',
  PERSONAL_DATA_EXPORT: 'personal_data.export',
  PERSONAL_DATA_ERASE: 'personal_data.erase',
} as const;

export type Permission = (typeof P)[keyof typeof P];

/**
 * Область видимости разрешения:
 * ALL — все записи; RESPONSIBLE — пользователь ответственный; TEAM — его команда;
 * ASSIGNED — он назначен; SELF — только данные о нём самом.
 */
export type Scope = 'ALL' | 'RESPONSIBLE' | 'TEAM' | 'ASSIGNED' | 'SELF';

/** Области, для которых нужно условие: какие записи в них входят. */
export type LimitedScope = Exclude<Scope, 'ALL'>;

export interface Grant {
  readonly permission: Permission;
  readonly scope: Scope;
}
