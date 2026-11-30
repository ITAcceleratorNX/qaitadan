import { Role } from '@prisma/client';
import { AccessContext } from './access-context';
import { P, type Permission } from './permissions';
import { scopeWhere } from './scope-where';

const contextFor = (roles: Role[], employeeId: string | null = 'employee-1') =>
  new AccessContext('user-1', roles, employeeId);

describe('AccessContext', () => {
  it('без ролей нет никаких прав', () => {
    const access = contextFor([]);

    expect(access.grants).toEqual([]);
    expect(access.can(P.CATALOG_READ)).toBe(false);
    expect(access.allows(P.COMPENSATION_READ, { SELF: true })).toBe(false);
  });

  it('одноразовый пароль закрывает все права до его смены', () => {
    const access = new AccessContext('user-1', [Role.CEO], null, null, true);

    expect(access.grants).toEqual([]);
    expect(access.allows(P.DEAL_READ, {})).toBe(false);
  });

  it('РОП + исполнитель: свои сделки и назначенные проекты, но не маржа проектов', () => {
    const access = contextFor([Role.SALES_HEAD, Role.PERFORMER]);

    expect([...access.scopesFor(P.DEAL_FINANCE_READ)]).toEqual(['RESPONSIBLE']);
    expect([...access.scopesFor(P.PROJECT_READ)]).toEqual(['ASSIGNED']);
    expect(access.can(P.PROJECT_FINANCE_READ)).toBe(false);
  });

  it('РОП + финансист: менять можно только свои сделки, хотя суммы видны у всех', () => {
    const access = contextFor([Role.SALES_HEAD, Role.FINANCIER]);

    expect([...access.scopesFor(P.DEAL_WRITE)]).toEqual(['RESPONSIBLE']);
    expect([...access.scopesFor(P.DEAL_AMOUNT_READ)].sort()).toEqual([
      'ALL',
      'RESPONSIBLE',
    ]);
  });

  it('области одного разрешения из разных ролей объединяются', () => {
    const access = contextFor([Role.TEAM_LEAD, Role.OPERATIONS_MARKETER]);

    expect([...access.scopesFor(P.TEAM_READ)].sort()).toEqual([
      'ASSIGNED',
      'TEAM',
    ]);
  });

  it('права для фронтенда отсортированы, без повторов и с областями', () => {
    const { grants } = contextFor([Role.TEAM_LEAD, Role.PERFORMER]);
    const keys = grants.map((g) => `${g.permission}:${g.scope}`);

    expect(keys).toEqual([...new Set(keys)].sort());
    expect(grants.filter((g) => g.permission === P.TASK_READ)).toEqual([
      { permission: P.TASK_READ, scope: 'ASSIGNED' },
      { permission: P.TASK_READ, scope: 'PARTICIPANT' },
    ]);
  });

  it.each<[string, Role[], Parameters<AccessContext['allows']>[1], boolean]>([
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
    expect(contextFor(roles).allows(P.COMPENSATION_READ, matches)).toBe(
      expected,
    );
  });
});

describe('scopeWhere', () => {
  interface Where {
    owner?: string;
    member?: string | null;
  }
  const filters = {
    RESPONSIBLE: ({ userId }: AccessContext): Where => ({ owner: userId }),
    ASSIGNED: ({ employeeId }: AccessContext): Where | null =>
      employeeId ? { member: employeeId } : null,
  };
  const where = (access: AccessContext, permission: Permission) =>
    scopeWhere<Where>(access, permission, filters);

  it('ALL не ограничивает выборку, даже если есть и узкая область', () => {
    expect(where(contextFor([Role.SALES_HEAD, Role.CEO]), P.DEAL_READ)).toEqual(
      {},
    );
  });

  it('подставляет пользователя или сотрудника из контекста', () => {
    const access = contextFor([Role.SALES_HEAD, Role.PERFORMER]);

    expect(where(access, P.DEAL_READ)).toEqual({
      AND: [{ OR: [{ owner: 'user-1' }] }],
    });
    expect(where(access, P.PROJECT_READ)).toEqual({
      AND: [{ OR: [{ member: 'employee-1' }] }],
    });
  });

  it.each<[string, AccessContext, Permission]>([
    ['нет права', contextFor([Role.ADMIN]), P.PROJECT_READ],
    ['нет сотрудника', contextFor([Role.PERFORMER], null), P.PROJECT_READ],
    [
      'модуль не описал область (TEAM)',
      contextFor([Role.TEAM_LEAD]),
      P.TEAM_READ,
    ],
  ])('закрывает всё, если %s', (_name, access, permission) => {
    // Пустой OR Prisma может отбросить, поэтому условие всегда ложно само по себе
    expect(where(access, permission)).toEqual({ AND: [{ id: { in: [] } }] });
  });
});

/**
 * Сделок в системе ещё нет, поэтому правило ТЗ №2 (§8, «Несколько ролей») проверяется на
 * тестовых записях. Так раздел продаж будет отдавать сделки в PR-3: записи отбирает самое
 * узкое право, а остальные поля добавляются для каждой записи отдельно.
 */
describe('Наборы полей при совмещении ролей (ТЗ №2, Т1)', () => {
  const ME = 'user-1';
  const DEALS = [
    { id: 'own', owner: ME, title: 'Своя', amount: '100', margin: '40' },
    {
      id: 'other',
      owner: 'user-2',
      title: 'Чужая',
      amount: '200',
      margin: '80',
    },
  ];

  function readDeals(...roles: Role[]) {
    const access = contextFor(roles);
    return DEALS.flatMap((deal) => {
      const scope = { RESPONSIBLE: deal.owner === access.userId };
      if (!access.allows(P.DEAL_AMOUNT_READ, scope)) return [];
      return {
        id: deal.id,
        amount: deal.amount,
        ...(access.allows(P.DEAL_READ, scope) && { title: deal.title }),
        ...(access.allows(P.DEAL_FINANCE_READ, scope) && {
          margin: deal.margin,
        }),
      };
    });
  }

  const OWN_FULL = { id: 'own', title: 'Своя', amount: '100', margin: '40' };

  it('финансист видит суммы всех сделок, но не карточки и не маржу', () => {
    expect(readDeals(Role.FINANCIER)).toEqual([
      { id: 'own', amount: '100' },
      { id: 'other', amount: '200' },
    ]);
  });

  it('РОП видит целиком только свою сделку, чужой для него нет', () => {
    expect(readDeals(Role.SALES_HEAD)).toEqual([OWN_FULL]);
  });

  it('РОП + финансист: своя сделка целиком, в чужой — только сумма', () => {
    expect(readDeals(Role.SALES_HEAD, Role.FINANCIER)).toEqual([
      OWN_FULL,
      { id: 'other', amount: '200' },
    ]);
  });

  it('CEO видит всё, исполнитель и администратор — ничего', () => {
    expect(readDeals(Role.CEO).map((deal) => deal.margin)).toEqual([
      '40',
      '80',
    ]);
    expect(readDeals(Role.PERFORMER, Role.ADMIN)).toEqual([]);
  });
});
