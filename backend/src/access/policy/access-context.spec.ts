import { Role } from '../../../test/support/roles';
import { accessFor, assignmentOf, heldOf } from '../../../test/support/access';
import { AccessContext } from './access-context';
import { P, type Permission } from './permissions';
import { type RoleAssignment, toAssignment } from './role-assignment';
import { scopeWhere } from './scope-where';

const QAITADAN = 'direction-qaitadan';
const ADWAVE = 'direction-adwave';

/** Контекст, где у каждой роли свои направления. */
const accessWith = (...assignments: RoleAssignment[]) =>
  new AccessContext('user-1', assignments, 'employee-1');

/** Роли, в качестве которых действует пользователь: id роли в тестах — её код. */
const granting = (
  access: AccessContext,
  permission: Permission,
  directionId: string | null,
) => access.rolesGranting(permission, directionId).map(({ id }) => id);

const scopesOf = (access: AccessContext, permission: Permission) =>
  [...access.scopesFor(permission).keys()].sort();

describe('AccessContext', () => {
  it('без ролей нет никаких прав', () => {
    const access = accessFor([]);

    expect(access.grants).toEqual([]);
    expect(access.can(P.CATALOG_READ)).toBe(false);
    expect(access.allows(P.COMPENSATION_READ, null, { SELF: true })).toBe(
      false,
    );
  });

  it('одноразовый пароль закрывает все права до его смены', () => {
    const access = new AccessContext(
      'user-1',
      [assignmentOf(Role.CEO, null)],
      null,
      null,
      true,
    );

    expect(access.assignments).toEqual([assignmentOf(Role.CEO, null)]);
    expect(access.grants).toEqual([]);
    expect(access.allows(P.DEAL_READ, null, {})).toBe(false);
    expect(access.rolesGranting(P.CONTRACT_APPROVE, null)).toEqual([]);
  });

  describe('rolesGranting: в каком качестве действует пользователь', () => {
    it('роли, которые дают разрешение, в порядке ролей пользователя', () => {
      const access = accessWith(
        assignmentOf(Role.OPERATIONS_DIRECTOR, null),
        assignmentOf(Role.SALES_HEAD, [QAITADAN]),
        assignmentOf(Role.CEO, null),
      );

      expect(granting(access, P.CONTRACT_APPROVE, QAITADAN)).toEqual([
        Role.OPERATIONS_DIRECTOR,
        Role.CEO,
      ]);
      expect(granting(access, P.DEAL_WRITE, QAITADAN)).toEqual([
        Role.SALES_HEAD,
      ]);
      expect(access.rolesGranting(P.DEAL_WRITE, QAITADAN)).toEqual([
        { id: Role.SALES_HEAD, name: Role.SALES_HEAD },
      ]);
    });

    it('роль другого направления права не даёт, личная область — даёт', () => {
      const access = accessWith(
        assignmentOf(Role.SALES_HEAD, [ADWAVE]),
        assignmentOf(Role.PERFORMER, [ADWAVE]),
      );

      expect(granting(access, P.DEAL_WRITE, QAITADAN)).toEqual([]);
      expect(granting(access, P.DEAL_WRITE, null)).toEqual([Role.SALES_HEAD]);
      expect(granting(access, P.ACCRUAL_READ, QAITADAN)).toEqual([
        Role.SALES_HEAD,
        Role.PERFORMER,
      ]);
    });
  });

  it('РОП + исполнитель: свои сделки и назначенные проекты, но не маржа проектов', () => {
    const access = accessFor([Role.SALES_HEAD, Role.PERFORMER]);

    expect(scopesOf(access, P.DEAL_FINANCE_READ)).toEqual(['RESPONSIBLE']);
    expect(scopesOf(access, P.PROJECT_READ)).toEqual(['ASSIGNED']);
    expect(access.can(P.PROJECT_FINANCE_READ)).toBe(false);
  });

  it('РОП + финансист: менять можно только свои сделки, хотя суммы видны у всех', () => {
    const access = accessFor([Role.SALES_HEAD, Role.FINANCIER]);

    expect(scopesOf(access, P.DEAL_WRITE)).toEqual(['RESPONSIBLE']);
    expect(scopesOf(access, P.DEAL_AMOUNT_READ)).toEqual([
      'ALL',
      'RESPONSIBLE',
    ]);
  });

  it('права для фронтенда отсортированы, без повторов, с областями и направлениями', () => {
    const { grants } = accessWith(
      assignmentOf(Role.TEAM_LEAD, [QAITADAN, ADWAVE]),
      assignmentOf(Role.PERFORMER, [ADWAVE]),
    );
    const keys = grants.map((g) => `${g.permission}:${g.scope}`);

    expect(keys).toEqual([...new Set(keys)].sort());
    expect(grants.filter((g) => g.permission === P.TASK_READ)).toEqual([
      {
        permission: P.TASK_READ,
        scope: 'ASSIGNED',
        directionIds: [ADWAVE, QAITADAN],
      },
      { permission: P.TASK_READ, scope: 'PARTICIPANT', directionIds: null },
    ]);
  });

  it.each<[string, Role[], Parameters<AccessContext['allows']>[2], boolean]>([
    ['ALL не зависит от записи', [Role.CEO], {}, true],
    ['запись в области', [Role.SALES_HEAD], { SELF: true }, true],
    ['запись не в области', [Role.SALES_HEAD], { SELF: false }, false],
    [
      'чужая область ничего не открывает',
      [Role.SALES_HEAD],
      { TEAM: true },
      false,
    ],
    ['область не передали', [Role.SALES_HEAD], {}, false],
    ['нет права', [Role.ADMIN], { SELF: true, TEAM: true }, false],
  ])('allows: %s', (_name, roles, matches, expected) => {
    expect(accessFor(roles).allows(P.COMPENSATION_READ, null, matches)).toBe(
      expected,
    );
  });
});

describe('Направления роли (ТЗ №2, №28)', () => {
  const assigned = { ASSIGNED: true };

  it('право действует только в направлениях роли', () => {
    const access = accessWith(assignmentOf(Role.TEAM_LEAD, [ADWAVE]));

    expect(access.allows(P.PROJECT_READ, ADWAVE, assigned)).toBe(true);
    expect(access.allows(P.PROJECT_READ, QAITADAN, assigned)).toBe(false);
    // Направление не заменяет область
    expect(access.allows(P.PROJECT_READ, ADWAVE, {})).toBe(false);
  });

  it('право одной роли не действует в направлении другой', () => {
    const access = accessWith(
      assignmentOf(Role.TEAM_LEAD, [ADWAVE]),
      assignmentOf(Role.PERFORMER, [QAITADAN]),
    );

    // Загрузку видит только тимлид, поэтому в Qaitadan она закрыта
    expect(access.allows(P.WORKLOAD_READ, ADWAVE, { TEAM: true })).toBe(true);
    expect(access.allows(P.WORKLOAD_READ, QAITADAN, { TEAM: true })).toBe(
      false,
    );
    // Назначенные проекты видят обе роли, поэтому направления складываются
    expect(access.allows(P.PROJECT_READ, ADWAVE, assigned)).toBe(true);
    expect(access.allows(P.PROJECT_READ, QAITADAN, assigned)).toBe(true);
  });

  it('направления складываются только внутри одной области', () => {
    const access = accessWith(
      assignmentOf(Role.TEAM_LEAD, [ADWAVE]),
      assignmentOf(Role.OPERATIONS_MARKETER, [QAITADAN]),
    );

    // Команда: TEAM — в Adwave, ASSIGNED — в Qaitadan
    expect(access.allows(P.TEAM_READ, ADWAVE, { TEAM: true })).toBe(true);
    expect(access.allows(P.TEAM_READ, QAITADAN, { TEAM: true })).toBe(false);
    expect(access.allows(P.TEAM_READ, QAITADAN, assigned)).toBe(true);
    expect(access.allows(P.TEAM_READ, ADWAVE, assigned)).toBe(false);
  });

  it('если одна из ролей работает везде, её право не сужается', () => {
    const access = accessWith(
      assignmentOf(Role.SALES_HEAD, [ADWAVE]),
      assignmentOf(Role.FINANCIER, null),
    );

    expect(access.allows(P.CONTRACT_READ, QAITADAN, {})).toBe(true);
    expect(access.allows(P.DEAL_READ, QAITADAN, { RESPONSIBLE: true })).toBe(
      false,
    );
  });

  it('личные области не зависят от направлений: своя задача и свои начисления', () => {
    const access = accessWith(assignmentOf(Role.PERFORMER, [ADWAVE]));

    expect(
      access.allows(P.DEAL_TASK_READ, QAITADAN, { PARTICIPANT: true }),
    ).toBe(true);
    expect(access.allows(P.ACCRUAL_READ, QAITADAN, { SELF: true })).toBe(true);
  });

  it('запись без направления ограничивает только область', () => {
    const access = accessWith(assignmentOf(Role.SALES_HEAD, [ADWAVE]));

    expect(access.allows(P.DEAL_READ, null, { RESPONSIBLE: true })).toBe(true);
    expect(access.allows(P.DEAL_READ, null, { RESPONSIBLE: false })).toBe(
      false,
    );
  });

  it('роль без направлений не даёт ничего, даже в личных областях; остальные роли действуют', () => {
    const broken = toAssignment(heldOf(Role.TEAM_LEAD, []));

    expect(broken.directionIds).toEqual([]);
    expect(accessWith(broken).grants).toEqual([]);
    const access = accessWith(broken, assignmentOf(Role.PERFORMER, [ADWAVE]));
    expect(access.scopesFor(P.WORKLOAD_READ)).toEqual(
      new Map([['SELF', null]]),
    );
    expect(access.can(P.PROJECT_READ)).toBe(true);
  });

  it('роль, которая работает везде, не сужают лишние направления', () => {
    const access = accessWith(toAssignment(heldOf(Role.CEO, [ADWAVE])));

    expect(access.allows(P.DEAL_READ, QAITADAN, {})).toBe(true);
  });
});

describe('scopeWhere', () => {
  interface Where {
    owner?: string;
    member?: string;
    direction?: string[];
  }
  const scopes = {
    RESPONSIBLE: ({ userId }: AccessContext): Where => ({ owner: userId }),
    ASSIGNED: ({ employeeId }: AccessContext): Where | null =>
      employeeId ? { member: employeeId } : null,
    SELF: ({ employeeId }: AccessContext): Where | null =>
      employeeId ? { member: employeeId } : null,
  };
  const direction = (ids: string[]): Where => ({ direction: ids });
  const NOTHING = { AND: [{ id: { in: [] } }] };

  const where = (access: AccessContext, permission: Permission) =>
    scopeWhere<Where>(access, permission, { direction, scopes });

  it('ALL не ограничивает выборку, даже если есть и узкая область', () => {
    for (const roles of [
      [Role.SALES_HEAD, Role.CEO],
      [Role.CEO, Role.SALES_HEAD],
    ]) {
      expect(where(accessFor(roles), P.DEAL_READ)).toEqual({});
    }
  });

  it('каждая область ограничена своими направлениями', () => {
    const access = accessWith(
      assignmentOf(Role.SALES_HEAD, [ADWAVE]),
      assignmentOf(Role.PERFORMER, [QAITADAN, ADWAVE]),
    );

    expect(where(access, P.DEAL_READ)).toEqual({
      AND: [{ OR: [{ AND: [{ owner: 'user-1' }, { direction: [ADWAVE] }] }] }],
    });
    expect(where(access, P.PROJECT_READ)).toEqual({
      AND: [
        {
          OR: [
            {
              AND: [
                { member: 'employee-1' },
                { direction: [QAITADAN, ADWAVE] },
              ],
            },
          ],
        },
      ],
    });
  });

  it('личная область не ограничена направлением', () => {
    expect(where(accessFor([Role.PERFORMER]), P.ACCRUAL_READ)).toEqual({
      AND: [{ OR: [{ AND: [{ member: 'employee-1' }] }] }],
    });
  });

  it('если у записей направления не бывает, действует только область', () => {
    const access = accessFor([Role.SALES_HEAD]);

    expect(
      scopeWhere<Where>(access, P.DEAL_READ, { direction: null, scopes }),
    ).toEqual({ AND: [{ OR: [{ AND: [{ owner: 'user-1' }] }] }] });
  });

  it('ALL в отдельных направлениях ограничивает выборку ими', () => {
    const access = accessFor([Role.PERFORMER], { directionIds: [ADWAVE] });

    expect(where(access, P.CATALOG_READ)).toEqual({
      AND: [{ OR: [{ AND: [{ direction: [ADWAVE] }] }] }],
    });
  });

  it.each<[string, AccessContext, Permission]>([
    ['нет права', accessFor([Role.ADMIN]), P.PROJECT_READ],
    [
      'нет сотрудника',
      accessFor([Role.PERFORMER], { employeeId: null }),
      P.PROJECT_READ,
    ],
    [
      'нет направлений',
      accessFor([Role.PERFORMER], { directionIds: [] }),
      P.PROJECT_READ,
    ],
    [
      'модуль не описал область (TEAM)',
      accessFor([Role.TEAM_LEAD]),
      P.TEAM_READ,
    ],
  ])('закрывает всё, если %s', (_name, access, permission) => {
    // Пустой OR Prisma может отбросить, поэтому условие всегда ложно само по себе
    expect(where(access, permission)).toEqual(NOTHING);
  });
});
