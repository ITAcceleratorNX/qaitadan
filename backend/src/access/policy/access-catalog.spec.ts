import {
  ACCESS_CATALOG,
  ACCESS_SECTIONS,
  SYSTEM_ONLY_PERMISSIONS,
  expandGrants,
  findLevel,
  isSensitiveGrant,
  levelsGranting,
} from './access-catalog';
import { P, type Permission } from './permissions';

/**
 * Единственные права, которые роль обычного уровня может получить на чужие записи. Её выдаёт
 * администратор, поэтому денег, себестоимости, маржи, ставок, личных данных и изменений
 * справочников здесь нет. Уровень каталога, который даёт что-то сверх списка, должен быть
 * чувствительным. Новое право сюда не попадёт, пока его не добавят осознанно.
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
  // Баллы и решение о бонусе — не деньги: сумма видна только с правом на начисления
  P.PROJECT_QUALITY_READ,
  P.PROJECT_QUALITY_WRITE,
  // Открывает только обзор: блоки считаются по собственным правам роли
  P.ANALYTICS_READ,
  P.REFERENCES_READ,
  // Рабочие дни месяца — не деньги и не личные данные
  P.FINANCE_CALENDAR_READ,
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

const levels = ACCESS_CATALOG.flatMap((resource) =>
  resource.levels.map((level) => ({ resource, level })),
);

describe('Каталог доступа (§3.1 плана ролей)', () => {
  it('коды ресурсов и уровней уникальны и проходят CHECK ck_role_grants_codes', () => {
    const codes = ACCESS_CATALOG.map(({ code }) => code);

    expect(new Set(codes).size).toBe(codes.length);
    for (const resource of ACCESS_CATALOG) {
      expect(resource.code).toMatch(/^[a-z][a-z0-9_]{0,49}$/);
      expect(Object.keys(ACCESS_SECTIONS)).toContain(resource.section);
      const levelCodes = resource.levels.map(({ code }) => code);
      expect(new Set(levelCodes).size).toBe(levelCodes.length);
      for (const code of levelCodes)
        expect(code).toMatch(/^[A-Z][A-Z0-9_]{0,49}$/);
    }
  });

  it('каждое разрешение — либо в одном ресурсе каталога, либо только у системных ролей', () => {
    const owners = new Map<Permission, string[]>();
    for (const resource of ACCESS_CATALOG) {
      const permissions = new Set(
        resource.levels.flatMap((level) => level.permissions),
      );
      for (const permission of permissions) {
        owners.set(permission, [
          ...(owners.get(permission) ?? []),
          resource.code,
        ]);
      }
    }
    const misplaced = Object.values(P).filter((permission) => {
      const inCatalog = owners.get(permission)?.length ?? 0;
      const systemOnly = SYSTEM_ONLY_PERMISSIONS.includes(permission);
      return systemOnly ? inCatalog > 0 : inCatalog !== 1;
    });

    expect(misplaced).toEqual([]);
  });

  it('системные права: учётные записи, роли, направления и персональные данные', () => {
    expect([...SYSTEM_ONLY_PERMISSIONS].sort()).toEqual(
      [
        P.USERS_MANAGE,
        P.USERS_MANAGE_STANDARD,
        P.USERS_MANAGE_MANAGEMENT,
        P.ROLES_READ,
        P.ROLES_MANAGE,
        P.DIRECTIONS_MANAGE,
        P.PERSONAL_DATA_EXPORT,
        P.PERSONAL_DATA_ERASE,
      ].sort(),
    );
  });

  it('уровни вкладываются: следующий включает разрешения и области предыдущего', () => {
    for (const resource of ACCESS_CATALOG) {
      resource.levels.forEach((level, index) => {
        const previous = resource.levels[index - 1];
        expect(level.scopes.length).toBeGreaterThan(0);
        if (!previous) return;
        expect(level.permissions).toEqual(
          expect.arrayContaining([...previous.permissions]),
        );
        expect(level.permissions.length).toBeGreaterThan(
          previous.permissions.length,
        );
        if (previous.sensitive) expect(level.sensitive).toBe(true);
      });
    }
  });

  it.each(
    levels.map(({ resource, level }) => [
      `${resource.code}.${level.code}`,
      level,
    ]),
  )(
    '%s: чувствителен тогда и только тогда, когда открывает что-то сверх безопасного',
    (_name, level) => {
      const unsafe = level.permissions.filter(
        (permission) => !SAFE_FOR_STANDARD.includes(permission),
      );

      expect(level.sensitive).toBe(unsafe.length > 0);
    },
  );

  it('требования ссылаются на существующие уровни других ресурсов', () => {
    for (const { resource, level } of levels) {
      for (const required of level.requires) {
        expect(required.resource).not.toBe(resource.code);
        expect(findLevel(required.resource, required.level)).toBeDefined();
      }
    }
  });

  it('кто меняет карточки сотрудников, видит все поля: форма не затрёт скрытые', () => {
    expect(findLevel('employees', 'WRITE')?.requires).toEqual([
      { resource: 'employee_contacts', level: 'READ' },
      { resource: 'employee_notes', level: 'READ' },
      { resource: 'compensation', level: 'READ' },
    ]);
  });
});

describe('Строки role_grants → разрешения', () => {
  it('уровень даёт свои разрешения в выданной области', () => {
    expect(
      expandGrants([
        { resource: 'deals', level: 'READ', scope: 'RESPONSIBLE' },
      ]),
    ).toEqual([
      { permission: P.DEAL_AMOUNT_READ, scope: 'RESPONSIBLE' },
      { permission: P.DEAL_READ, scope: 'RESPONSIBLE' },
    ]);
  });

  it.each([
    [
      'неизвестный ресурс',
      { resource: 'unknown', level: 'READ', scope: 'ALL' },
    ],
    [
      'неизвестный уровень',
      { resource: 'deals', level: 'ADMIN', scope: 'ALL' },
    ],
    [
      'область, в которой уровень не выдают',
      { resource: 'compensation', level: 'WRITE', scope: 'SELF' },
    ],
  ] as const)('%s не даёт ничего', (_name, row) => {
    expect(expandGrants([row])).toEqual([]);
    expect(isSensitiveGrant(row)).toBe(false);
  });

  it('чувствительность зависит от области: свои данные (SELF) уровень не повышают', () => {
    expect(
      isSensitiveGrant({ resource: 'accruals', level: 'READ', scope: 'SELF' }),
    ).toBe(false);
    expect(
      isSensitiveGrant({ resource: 'accruals', level: 'READ', scope: 'ALL' }),
    ).toBe(true);
  });

  it('levelsGranting: уровни, которые дают разрешение, с их областями', () => {
    expect(levelsGranting(P.DEAL_READ)).toEqual([
      { resource: 'deals', level: 'READ', scopes: ['ALL', 'RESPONSIBLE'] },
      { resource: 'deals', level: 'WRITE', scopes: ['ALL', 'RESPONSIBLE'] },
    ]);
  });
});
