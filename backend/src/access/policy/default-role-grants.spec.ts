import { Role } from '../../../test/support/roles';
import { accessFor } from '../../../test/support/access';
import { P, type Permission, type Scope } from './permissions';

const A = 'ALL';
const R = 'RESPONSIBLE';
const T = 'TEAM';
const S = 'ASSIGNED';
const U = 'PARTICIPANT';
const ME = 'SELF';

type Cell = readonly Scope[];

/**
 * Права ролей по умолчанию — те, что получает компания при запуске: системные роли —
 * system-roles.ts, остальные — строки role_grants базовой миграции. Здесь они берутся из
 * эталона test/support/default-role-grants.ts: с базой его сверяет role-defaults.int-spec.ts.
 * Компания может изменить роли в CRM, а эти таблицы описывают только исходное состояние.
 *
 * Таблица чтения §6.2 плана, переписанная вручную: тест сверяет код с решением, а не с самим
 * собой. Здесь есть строки, для которых права уже созданы. Права новых разделов (клиенты,
 * реквизиты, объёмы из договора, основание начисления, календарь) появятся вместе с ними.
 *
 * Столбцы: CEO и опер. директор; РОП; финансист и бухгалтер; тимлид; маркетолог; исполнитель.
 */
const READ: readonly (readonly [Permission, ...Cell[]])[] = [
  [P.CLIENT_MINIMAL_READ, [A], [R], [A], [S], [S], [S]],
  [P.CLIENT_READ, [A], [R], [], [S], [S], []],
  [P.CLIENT_REQUISITES_READ, [A], [R], [A], [], [], []],
  [P.DEAL_READ, [A], [R], [], [], [], []],
  [P.DEAL_AMOUNT_READ, [A], [R], [A], [], [], []],
  [P.DEAL_FINANCE_READ, [A], [R], [], [], [], []],
  [P.CONTRACT_SCOPE_READ, [A], [R], [A], [S], [S], [S]],
  [P.CONTRACT_READ, [A], [R], [A], [], [], []],
  [P.PROJECT_LINK_READ, [A], [], [A], [S], [S], [S]],
  [P.PROJECT_SCOPE_READ, [A], [], [], [S], [S], [S]],
  [P.PROJECT_SCOPE_ALL_READ, [A], [], [], [S], [S], []],
  [P.PRELIMINARY_TEAM_READ, [A], [], [], [], [], []],
  [P.PROLONGATION_READ, [A], [], [], [S], [S], []],
  [P.PROJECT_QUALITY_READ, [A], [], [], [R], [R], []],
  [P.ANALYTICS_READ, [A], [], [A], [A], [A], []],
  [P.PROJECT_READ, [A], [], [], [S], [S], [S]],
  [P.PROJECT_FINANCE_READ, [A], [], [], [], [], []],
  [P.TEAM_READ, [A], [], [], [T], [S], [S]],
  [P.WORKLOAD_READ, [A], [], [], [T], [], [ME]],
  [P.DEAL_TASK_READ, [A], [U], [U], [U], [U], [U]],
  [P.TASK_READ, [A], [U], [U], [S, U], [S, U], [U]],
  [P.EVENT_READ, [A], [], [], [S], [S], [U]],
  [P.COMPENSATION_READ, [A], [ME], [], [], [], []],
  [P.BASE_RATES_READ, [A], [], [], [], [], []],
  [P.ACCRUAL_READ, [A], [ME], [A], [], [], [ME]],
  [P.ACCRUAL_BASIS_READ, [A], [ME], [A], [], [], []],
  [P.FINANCE_PARAMETERS_READ, [A], [], [A], [], [], []],
  [P.FINANCE_CALENDAR_READ, [A], [], [A], [], [], []],
  [P.INVOICE_READ, [A], [], [A], [], [], []],
  [P.EMPLOYEES_CONTACTS_READ, [A], [], [], [T], [S], []],
  [P.EMPLOYEES_NOTES_READ, [A], [], [], [], [], []],
  [P.REFERENCES_READ, [A], [A], [A], [A], [A], [A]],
  [P.CATALOG_READ, [A], [A], [A], [A], [A], [A]],
  [P.EMPLOYEES_READ, [A], [A], [A], [A], [A], [A]],
];

const COLUMN: Readonly<Partial<Record<Role, number>>> = {
  CEO: 0,
  OPERATIONS_DIRECTOR: 0,
  SALES_HEAD: 1,
  FINANCIER: 2,
  ACCOUNTANT: 2,
  TEAM_LEAD: 3,
  OPERATIONS_MARKETER: 4,
  PERFORMER: 5,
};

/** Администратор видит только справочники, каталог и сотрудников, закрытые роли — ничего. */
const ADMIN_READS: readonly Permission[] = [
  P.REFERENCES_READ,
  P.CATALOG_READ,
  P.EMPLOYEES_READ,
];

const MANAGEMENT: readonly Role[] = ['CEO', 'OPERATIONS_DIRECTOR'];
const OPS: readonly Role[] = ['OPERATIONS_DIRECTOR'];

/** Таблица действий §6.2: у кого есть право и с какой областью. */
const BUSINESS_ROLES: readonly Role[] = [
  'CEO',
  'OPERATIONS_DIRECTOR',
  'SALES_HEAD',
  'FINANCIER',
  'ACCOUNTANT',
  'TEAM_LEAD',
  'OPERATIONS_MARKETER',
  'PERFORMER',
];
const ACTIONS: readonly (readonly [
  Permission,
  readonly Role[],
  Scope | Readonly<Partial<Record<Role, Scope>>>,
])[] = [
  [
    P.TASK_CREATE,
    [
      'CEO',
      'OPERATIONS_DIRECTOR',
      'TEAM_LEAD',
      'OPERATIONS_MARKETER',
      'PERFORMER',
    ],
    {
      CEO: A,
      OPERATIONS_DIRECTOR: A,
      TEAM_LEAD: S,
      OPERATIONS_MARKETER: S,
      PERFORMER: S,
    },
  ],
  // Кому ставить задачу в своём проекте (ТЗ №2 §5), ADR-26: правило по правам, а не по коду роли
  [P.TASK_ASSIGN_MEMBERS, ['TEAM_LEAD'], S],
  [P.TASK_ASSIGN_MARKETING, ['OPERATIONS_MARKETER'], S],
  [P.TASK_ASSIGN_BY_PROJECT_ROLE, ['PERFORMER'], S],
  [
    P.STRATEGY_SESSION_WRITE,
    ['CEO', 'OPERATIONS_MARKETER'],
    { CEO: A, OPERATIONS_MARKETER: S },
  ],
  [P.TASK_EXECUTE, BUSINESS_ROLES, U],
  [P.TASK_REVIEW, BUSINESS_ROLES, U],
  [P.TASK_CANCEL, BUSINESS_ROLES, U],
  [P.TASK_DELETE, BUSINESS_ROLES, U],
  [P.TASK_REASSIGN, OPS, A],
  [P.PROJECT_CREATE, OPS, A],
  [P.PROJECT_WRITE, OPS, A],
  [P.PROJECT_TEAM_WRITE, OPS, A],
  [P.PROJECT_HANDOVER, OPS, A],
  [P.PROJECT_SCOPE_ASSIGN, OPS, A],
  [P.PRELIMINARY_TEAM_WRITE, OPS, A],
  // Опер. директор ведёт периоды и данные периода AdWave всех проектов
  [
    P.PROJECT_PERIOD_WRITE,
    [...OPS, 'TEAM_LEAD', 'OPERATIONS_MARKETER'],
    { OPERATIONS_DIRECTOR: A, TEAM_LEAD: R, OPERATIONS_MARKETER: R },
  ],
  [
    P.PROJECT_QUALITY_WRITE,
    [...OPS, 'TEAM_LEAD', 'OPERATIONS_MARKETER'],
    { OPERATIONS_DIRECTOR: A, TEAM_LEAD: R, OPERATIONS_MARKETER: R },
  ],
  [P.PROJECT_TARGET_ASSIGN, ['TEAM_LEAD'], A],
  [P.PROJECT_DISTRIBUTION_READ, ['TEAM_LEAD'], A],
  [P.PROLONGATION_WRITE, ['TEAM_LEAD', 'OPERATIONS_MARKETER'], S],
  [P.CLIENT_WRITE, ['SALES_HEAD'], R],
  [P.DOCUMENT_TEMPLATES_READ, ['CEO', 'OPERATIONS_DIRECTOR', 'ACCOUNTANT'], A],
  [P.DOCUMENT_TEMPLATES_WRITE, ['ACCOUNTANT'], A],
  [P.DEAL_WRITE, ['SALES_HEAD'], R],
  [P.DEAL_REASSIGN, MANAGEMENT, A],
  [P.CONTRACT_WRITE, MANAGEMENT, A],
  [P.CONTRACT_NUMBER_WRITE, ['ACCOUNTANT'], A],
  [P.CONTRACT_APPROVE, MANAGEMENT, A],
  [P.CONTRACT_SIGN, ['ACCOUNTANT'], A],
  [P.CATALOG_WRITE, OPS, A],
  [P.EMPLOYEES_WRITE, OPS, A],
  [P.REFERENCES_WRITE, OPS, A],
  [P.COMPENSATION_WRITE, OPS, A],
  [P.BASE_RATES_WRITE, ['CEO'], A],
  [P.FINANCE_PARAMETERS_WRITE, ['CEO'], A],
  [P.FINANCE_PARAMETERS_ACTIVATE, ['CEO'], A],
  // ADR-29, В1–В2: черновики считают руководство и финансист; подтверждение не выдано никому
  [P.ACCRUAL_CALCULATE, ['CEO', 'OPERATIONS_DIRECTOR', 'FINANCIER'], A],
  [P.ACCRUAL_STATEMENT_SUBMIT, ['CEO', 'OPERATIONS_DIRECTOR', 'FINANCIER'], A],
  [P.ACCRUAL_STATEMENT_RETURN, [], A],
  [P.ACCRUAL_APPROVE, [], A],
  [P.ACCRUAL_PERIOD_CLOSE, [], A],
  [P.ACCRUAL_ADJUST, [], A],
  [P.ACCRUAL_EXPORT, [], A],
  [P.FINANCE_CALENDAR_WRITE, ['CEO', 'FINANCIER'], A],
  [P.DIRECTIONS_MANAGE, MANAGEMENT, A],
  [P.USERS_MANAGE, ['ADMIN', ...MANAGEMENT], A],
  [P.USERS_MANAGE_STANDARD, ['ADMIN'], A],
  [P.USERS_MANAGE_MANAGEMENT, MANAGEMENT, A],
  // Решение ПМ №34: настраивают роли CEO и опер. директор, администратор только смотрит
  [P.ROLES_READ, ['ADMIN', ...MANAGEMENT], A],
  [P.ROLES_MANAGE, MANAGEMENT, A],
  [P.ACCESS_LOG_READ, ['ADMIN', ...MANAGEMENT], A],
  [P.AUDIT_READ, MANAGEMENT, A],
  [P.PERSONAL_DATA_EXPORT, MANAGEMENT, A],
  [P.PERSONAL_DATA_ERASE, MANAGEMENT, A],
];

const ALL_ROLES = Object.values(Role);

const contextFor = (role: Role) => accessFor([role]);

function expectedScopes(
  role: Role,
  permission: Permission,
  cells: readonly Cell[],
): Cell {
  if (role === Role.ADMIN) return ADMIN_READS.includes(permission) ? [A] : [];
  const column = COLUMN[role];
  return column === undefined ? [] : (cells[column] ?? []);
}

describe('Права ролей по умолчанию (§6.2 плана, ТЗ №2)', () => {
  it.each(ALL_ROLES)('%s: области чтения совпадают с планом', (role) => {
    const access = contextFor(role);
    const actual = READ.map(([permission]) => [
      permission,
      [...access.scopesFor(permission).keys()].sort(),
    ]);
    const expected = READ.map(([permission, ...cells]) => [
      permission,
      [...expectedScopes(role, permission, cells)].sort(),
    ]);

    expect(actual).toEqual(expected);
  });

  it.each(ACTIONS)('%s есть только у %j', (permission, roles, scope) => {
    const actual = ALL_ROLES.map((role) => [
      role,
      [...contextFor(role).scopesFor(permission).keys()],
    ]);
    const expected = ALL_ROLES.map((role) => [
      role,
      roles.includes(role)
        ? [typeof scope === 'string' ? scope : scope[role]]
        : [],
    ]);

    expect(actual).toEqual(expected);
  });

  it('каждое разрешение каталога есть ровно в одной из таблиц выше', () => {
    const covered = [...READ, ...ACTIONS].map(([permission]) => permission);

    expect(covered.sort()).toEqual(Object.values(P).sort());
  });

  it('полная карточка сделки всегда включает её сумму, в тех же областях', () => {
    for (const role of ALL_ROLES) {
      const access = contextFor(role);
      const amount = access.scopesFor(P.DEAL_AMOUNT_READ);
      for (const scope of access.scopesFor(P.DEAL_READ).keys()) {
        expect(amount.has(scope)).toBe(true);
      }
    }
  });

  it('кто меняет карточки сотрудников, видит все поля: форма не затрёт скрытые', () => {
    const editors = ALL_ROLES.map(contextFor).filter((access) =>
      access.can(P.EMPLOYEES_WRITE),
    );

    expect(editors).toHaveLength(1);
    for (const access of editors) {
      for (const permission of [
        P.EMPLOYEES_CONTACTS_READ,
        P.EMPLOYEES_NOTES_READ,
        P.COMPENSATION_READ,
      ]) {
        expect(access.allows(permission, null, {})).toBe(true);
      }
    }
  });
});
