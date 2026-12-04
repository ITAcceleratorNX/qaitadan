import { Role } from '@prisma/client';
import {
  ROLE_LEVELS,
  type RoleLevel,
  accountLevel,
  isLevelRaised,
} from './account-level';
import { P, type Permission } from './permissions';
import { ROLE_GRANTS } from './role-grants';

const ALL_ROLES = Object.values(Role);

/** Таблица §6.1 плана, переписанная вручную: изменение уровня будет видно здесь. */
const EXPECTED: Readonly<Record<RoleLevel, readonly Role[]>> = {
  SERVER: ['ADMIN', 'CEO', 'OPERATIONS_DIRECTOR'],
  MANAGEMENT: ['ACCOUNTANT', 'FINANCIER', 'SALES_HEAD'],
  STANDARD: ['OPERATIONS_MARKETER', 'PERFORMER', 'TEAM_LEAD'],
  CLOSED: ['LAWYER', 'SALES'],
};

/**
 * Единственные права, которые роль обычного уровня может получить на чужие записи. Её выдаёт
 * администратор, поэтому денег, себестоимости, маржи и учётных записей здесь нет. Новое право
 * сюда не попадёт, пока его не добавят осознанно; на свои данные (SELF) можно любое.
 */
const SAFE_FOR_STANDARD: readonly Permission[] = [
  P.PROJECT_LINK_READ,
  P.PROJECT_DISTRIBUTION_READ,
  P.PROJECT_SCOPE_READ,
  P.PROJECT_SCOPE_ALL_READ,
  P.PROJECT_TARGET_ASSIGN,
  P.PROJECT_PERIOD_WRITE,
  P.PROLONGATION_READ,
  P.PROLONGATION_WRITE,
  P.REFERENCES_READ,
  P.CATALOG_READ,
  P.EMPLOYEES_READ,
  P.EMPLOYEES_CONTACTS_READ,
  P.CONTRACT_SCOPE_READ,
  P.CLIENT_MINIMAL_READ,
  P.CLIENT_READ,
  P.PROJECT_READ,
  P.TEAM_READ,
  P.WORKLOAD_READ,
  P.TASK_READ,
  P.TASK_CREATE,
  P.TASK_ASSIGN_MEMBERS,
  P.TASK_ASSIGN_MARKETING,
  P.TASK_ASSIGN_BY_PROJECT_ROLE,
  P.TASK_EXECUTE,
  P.TASK_REVIEW,
  P.TASK_CANCEL,
  P.TASK_DELETE,
  P.EVENT_READ,
  P.STRATEGY_SESSION_WRITE,
  P.DEAL_TASK_READ,
];

describe('Уровни ролей (§6.1 плана)', () => {
  it('уровень каждой роли совпадает с планом', () => {
    const actual = Object.fromEntries(
      Object.keys(EXPECTED).map((level) => [
        level,
        ALL_ROLES.filter((role) => ROLE_LEVELS[role] === level).sort(),
      ]),
    );

    expect(actual).toEqual(EXPECTED);
  });

  it.each(ALL_ROLES.filter((role) => ROLE_LEVELS[role] === 'STANDARD'))(
    '%s не открывает чужие деньги и управление учётными записями',
    (role) => {
      const unsafe = ROLE_GRANTS[role].filter(
        ({ permission, scope }) =>
          scope !== 'SELF' && !SAFE_FOR_STANDARD.includes(permission),
      );

      expect(unsafe).toEqual([]);
    },
  );

  it('учётными записями управляют только роли серверного уровня', () => {
    const managing: readonly Permission[] = [
      P.USERS_MANAGE,
      P.USERS_MANAGE_STANDARD,
      P.USERS_MANAGE_MANAGEMENT,
    ];
    const managers = ALL_ROLES.filter((role) =>
      ROLE_GRANTS[role].some(({ permission }) => managing.includes(permission)),
    );

    expect(managers.sort()).toEqual(EXPECTED.SERVER);
  });

  it('закрытые роли не дают никаких прав', () => {
    expect(EXPECTED.CLOSED.flatMap((role) => ROLE_GRANTS[role])).toEqual([]);
  });

  it.each<[Role[], string]>([
    [[], 'STANDARD'],
    [['PERFORMER', 'TEAM_LEAD'], 'STANDARD'],
    [['SALES'], 'STANDARD'],
    [['PERFORMER', 'SALES_HEAD'], 'MANAGEMENT'],
    [['LAWYER', 'ACCOUNTANT'], 'MANAGEMENT'],
    [['ACCOUNTANT', 'ADMIN', 'PERFORMER'], 'SERVER'],
  ])('accountLevel(%j) = %s', (roles, expected) => {
    expect(accountLevel(roles)).toBe(expected);
    expect(accountLevel([...roles].reverse())).toBe(expected);
  });

  it.each<[Role[], Role[], boolean]>([
    [[], ['PERFORMER'], false],
    [['PERFORMER'], ['PERFORMER', 'FINANCIER'], true],
    [['FINANCIER'], ['FINANCIER', 'CEO'], true],
    [['SALES'], ['ACCOUNTANT'], true],
    [['FINANCIER'], ['ACCOUNTANT', 'PERFORMER'], false],
    [['CEO'], ['ADMIN'], false],
    [['CEO'], ['PERFORMER'], false],
  ])('isLevelRaised(%j → %j) = %s', (before, after, expected) => {
    expect(isLevelRaised(before, after)).toBe(expected);
  });
});
