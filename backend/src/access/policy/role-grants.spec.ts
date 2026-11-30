import { Role } from '@prisma/client';
import { AccessContext } from './access-context';
import { P, type Permission, type Scope } from './permissions';

type Cell = Scope | '—';

/**
 * Таблица §6.2 плана, переписанная вручную: тест сверяет код с решением ПМ, а не с самим собой.
 * «Задачи сделок» и «Задачи проектов» — разные столбцы: РОП видит задачи только по сделкам.
 */
const COLUMNS = [
  P.DEAL_READ,
  P.DEAL_FINANCE_READ,
  P.CONTRACT_READ,
  P.PROJECT_READ,
  P.PROJECT_FINANCE_READ,
  P.TEAM_READ,
  P.WORKLOAD_READ,
  P.COMPENSATION_READ,
  P.ACCRUAL_READ,
  P.DEAL_TASK_READ,
  P.TASK_READ,
] as const;

const A = 'ALL';
const R = 'RESPONSIBLE';
const T = 'TEAM';
const S = 'ASSIGNED';
const ME = 'SELF';

const MATRIX: Readonly<Record<Role, readonly Cell[]>> = {
  //                    сделки фин. дог. проект маржа команда загр. оклады начисл. зад.сд. зад.пр.
  CEO: [A, A, A, A, A, A, A, A, A, A, A],
  OPERATIONS_DIRECTOR: [A, A, A, A, A, A, A, A, A, A, A],
  SALES_HEAD: [A, A, '—', '—', '—', '—', '—', ME, ME, A, '—'],
  SALES: [R, R, '—', '—', '—', '—', '—', ME, ME, R, '—'],
  FINANCIER: [A, '—', A, '—', '—', '—', '—', '—', A, '—', '—'],
  ACCOUNTANT: [A, '—', A, '—', '—', '—', '—', '—', A, '—', '—'],
  TEAM_LEAD: ['—', '—', '—', T, '—', T, T, ME, ME, '—', T],
  OPERATIONS_MARKETER: ['—', '—', '—', S, '—', S, S, ME, ME, '—', S],
  PERFORMER: ['—', '—', '—', S, '—', '—', '—', ME, ME, '—', S],
  LAWYER: ['—', '—', A, '—', '—', '—', '—', '—', '—', '—', '—'],
  ADMIN: ['—', '—', '—', '—', '—', '—', '—', '—', '—', '—', '—'],
};

const ALL_ROLES = Object.values(Role);

/** Разрешения вне таблицы §6.2: у кого они есть в любой области. */
const EXCLUSIVE_GRANTS: readonly (readonly [Permission, readonly Role[]])[] = [
  [P.USERS_MANAGE, ['ADMIN', 'CEO', 'OPERATIONS_DIRECTOR']],
  [P.PRIVILEGED_ROLES_GRANT, ['CEO', 'OPERATIONS_DIRECTOR']],
  [P.CATALOG_WRITE, ['ADMIN', 'OPERATIONS_DIRECTOR']],
  [P.EMPLOYEES_WRITE, ['ADMIN', 'OPERATIONS_DIRECTOR']],
  [P.REFERENCES_WRITE, ['ADMIN', 'OPERATIONS_DIRECTOR']],
  [P.DIRECTIONS_MANAGE, ['CEO', 'OPERATIONS_DIRECTOR']],
  [P.COMPENSATION_WRITE, ['CEO', 'OPERATIONS_DIRECTOR']],
  [P.AUDIT_READ, ['CEO', 'OPERATIONS_DIRECTOR']],
  [P.PERSONAL_DATA_EXPORT, ['CEO', 'OPERATIONS_DIRECTOR']],
  [P.PERSONAL_DATA_ERASE, ['CEO', 'OPERATIONS_DIRECTOR']],
  [P.CONTRACT_SIGN, ['ACCOUNTANT']],
  [P.CONTRACT_APPROVE, ['LAWYER']],
  [P.DEAL_WRITE, ['CEO', 'OPERATIONS_DIRECTOR', 'SALES', 'SALES_HEAD']],
  [P.INVOICE_READ, ['ACCOUNTANT', 'CEO', 'FINANCIER', 'OPERATIONS_DIRECTOR']],
  [P.CATALOG_READ, [...ALL_ROLES].sort()],
  [P.EMPLOYEES_READ, [...ALL_ROLES].sort()],
];

const contextFor = (...roles: Role[]) =>
  new AccessContext('user-1', roles, 'employee-1');

const rolesWith = (permission: Permission): Role[] =>
  ALL_ROLES.filter((role) => contextFor(role).can(permission)).sort();

describe('Матрица ролей (§6.2 плана)', () => {
  it.each(ALL_ROLES)('%s: области чтения совпадают с планом', (role) => {
    const access = contextFor(role);
    const actual = COLUMNS.map((permission) => [
      permission,
      [...access.scopesFor(permission)],
    ]);
    const expected = COLUMNS.map((permission, index) => {
      const cell = MATRIX[role][index];
      return [permission, cell === '—' ? [] : [cell]];
    });

    expect(actual).toEqual(expected);
  });

  it.each(EXCLUSIVE_GRANTS)('%s есть только у %j', (permission, roles) => {
    expect(rolesWith(permission)).toEqual(roles);
  });

  it('каждое разрешение каталога есть в одной из таблиц выше', () => {
    const covered = [...COLUMNS, ...EXCLUSIVE_GRANTS.map(([name]) => name)];

    expect(covered.sort()).toEqual(Object.values(P).sort());
  });
});
