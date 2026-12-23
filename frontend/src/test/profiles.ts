import type { GrantResponse } from '../shared/api/schema';

type Scope = GrantResponse['scope'];
type Permission = GrantResponse['permission'];

const grant = (scope: Scope, ...permissions: Permission[]): GrantResponse[] =>
  permissions.map((permission) => ({ permission, scope, directionIds: null }));

/**
 * Права демо-профилей seed для проверок меню. Копия прав ролей по умолчанию backend
 * (backend/test/support/default-role-grants.ts): при их изменении обновить и здесь.
 */
const BASIC = grant('ALL', 'references.read', 'catalog.read', 'employees.read');

const BUSINESS = [
  ...BASIC,
  ...grant(
    'PARTICIPANT',
    'deal.task.read',
    'task.read',
    'task.execute',
    'task.review',
    'task.cancel',
    'task.delete',
  ),
];

/** Общее у руководства (MANAGEMENT в system-roles.ts) */
const MANAGEMENT = [
  ...BASIC,
  ...grant(
    'ALL',
    'client.minimal.read',
    'client.requisites.read',
    'client.read',
    'deal.read',
    'deal.amount.read',
    'deal.finance.read',
    'deal.task.read',
    'contract.scope.read',
    'contract.read',
    'project.read',
    'project.link.read',
    'project.scope.read',
    'project.scope.all.read',
    'preliminary_team.read',
    'prolongation.read',
    'project.finance.read',
    'analytics.read',
    'finance.parameters.read',
    'task.read',
    'event.read',
    'team.read',
    'workload.read',
    'compensation.read',
    'base_rates.read',
    'accrual.read',
    'accrual.basis.read',
    'accrual.calculate',
    'finance.calendar.read',
    'invoice.read',
    'employees.contacts.read',
    'employees.notes.read',
    'audit.read',
    'access_log.read',
    'users.manage',
    'users.manage.management',
    'roles.read',
    'roles.manage',
    'directions.manage',
    'catalog.write',
    'employees.write',
    'references.write',
    'compensation.write',
  ),
];

/** Опер. директор: запуск, команда и передача проектов (system-roles.ts) */
const OPERATIONS_PROJECTS = [
  ...grant(
    'ALL',
    'task.create',
    'task.reassign',
    'project.create',
    'project.write',
    'project.team.write',
    'project.handover',
    'project.scope.assign',
    'preliminary_team.write',
  ),
  ...grant('RESPONSIBLE', 'project.period.write'),
];

/** ops@ — опер. директор: полный демонстрационный доступ */
export const OPERATIONS_DIRECTOR = [...MANAGEMENT, ...OPERATIONS_PROJECTS];

/** CEO: управленческий доступ, базовые ставки и финансовый профиль */
export const CEO = [
  ...MANAGEMENT,
  ...grant(
    'ALL',
    'base_rates.write',
    'finance.parameters.write',
    'finance.parameters.activate',
    'finance.calendar.write',
  ),
];

/** Финансист: утверждённый финансовый профиль без права его менять */
export const FINANCIER = [
  ...BUSINESS,
  ...grant(
    'ALL',
    'client.minimal.read',
    'client.requisites.read',
    'deal.amount.read',
    'contract.scope.read',
    'contract.read',
    'project.link.read',
    'accrual.read',
    'accrual.basis.read',
    'finance.parameters.read',
    'finance.calendar.read',
    'invoice.read',
    'analytics.read',
  ),
  ...grant('ALL', 'accrual.calculate', 'finance.calendar.write'),
];

/** admin@ — только учётные записи и доступы */
export const ADMIN = [
  ...BASIC,
  ...grant(
    'ALL',
    'users.manage',
    'users.manage.standard',
    'roles.read',
    'access_log.read',
  ),
];

/** sales@ — РОП: свои клиенты и сделки, собственные начисления */
export const SALES_HEAD = [
  ...BUSINESS,
  ...grant(
    'RESPONSIBLE',
    'client.minimal.read',
    'client.requisites.read',
    'client.read',
    'client.write',
    'deal.read',
    'deal.amount.read',
    'deal.finance.read',
    'deal.write',
    'contract.scope.read',
    'contract.read',
  ),
  ...grant('SELF', 'compensation.read', 'accrual.read', 'accrual.basis.read'),
];

/** lead@ — тимлид: назначенные проекты и своя команда */
export const TEAM_LEAD = [
  ...BUSINESS,
  ...grant('ASSIGNED', 'task.create', 'task.assign.members', 'event.read'),
  ...grant('ALL', 'project.distribution.read', 'project.target.assign'),
  ...grant(
    'ASSIGNED',
    'project.link.read',
    'project.scope.read',
    'project.scope.all.read',
    'prolongation.read',
    'prolongation.write',
    'contract.scope.read',
    'client.minimal.read',
    'client.read',
    'project.read',
    'task.read',
  ),
  ...grant('TEAM', 'team.read', 'workload.read', 'employees.contacts.read'),
];
