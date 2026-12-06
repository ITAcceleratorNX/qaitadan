import { type Prisma, PrismaClient } from '@prisma/client';
import { Role } from '../support/roles';
import {
  type AccessContext,
  P,
  type Permission,
  scopeWhere,
} from '../../src/access/policy';
import { accessFor } from '../support/access';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { createEmployee, createUser } from '../support/factories';

/** Справочник сотрудников — самая простая таблица, где есть «свои» записи. */
const ownEmployee = (access: AccessContext) =>
  scopeWhere<Prisma.EmployeeWhereInput>(access, P.ACCRUAL_READ, {
    direction: null,
    scopes: {
      SELF: ({ employeeId }) => (employeeId ? { id: employeeId } : null),
    },
  });

describe('Области видимости и email на реальной БД', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;

  beforeAll(async () => {
    database = await createTestDatabase();
    prisma = new PrismaClient({ datasourceUrl: database.url });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  const visibleIds = async (access: AccessContext) => {
    const employees = await prisma.employee.findMany({
      where: ownEmployee(access),
      select: { id: true },
    });
    return employees.map(({ id }) => id);
  };

  it('ALL видит всё, SELF — только своё, без области или сотрудника — ничего', async () => {
    const user = await createUser(prisma);
    const own = await createEmployee(prisma);
    const other = await createEmployee(prisma);
    const context = (roles: Role[], employeeId: string | null) =>
      accessFor(roles, { userId: user.id, employeeId });

    expect((await visibleIds(context([Role.CEO], null))).sort()).toEqual(
      [own.id, other.id].sort(),
    );
    expect(await visibleIds(context([Role.PERFORMER], own.id))).toEqual([
      own.id,
    ]);
    // Условий нет — запрос обязан вернуть пустой результат, а не всю таблицу
    expect(await visibleIds(context([Role.PERFORMER], null))).toEqual([]);
    expect(await visibleIds(context([Role.ADMIN], own.id))).toEqual([]);
    expect(await visibleIds(context([], own.id))).toEqual([]);
  });

  /**
   * Область почти всегда объединяют с другими условиями. Пустой OR внутри AND Prisma 6.19
   * отбрасывает (последний тест), поэтому scopeWhere его не использует.
   */
  describe('область не теряется при объединении с другими условиями', () => {
    type Where = Prisma.EmployeeWhereInput;

    const combine: readonly (readonly [
      string,
      (scope: Where, id: string) => Where,
    ])[] = [
      ['одна', (scope) => scope],
      ['...scope, id', (scope, id) => ({ ...scope, id })],
      ['id, ...scope', (scope, id) => ({ id, ...scope })],
      ['...scope, OR', (scope, id) => ({ ...scope, OR: [{ id }] })],
      ['AND: scope', (scope) => ({ AND: scope })],
      ['AND: [scope]', (scope) => ({ AND: [scope] })],
      ['AND: [id, scope]', (scope, id) => ({ AND: [{ id }, scope] })],
      [
        'OR: [..., AND: [id, scope]]',
        (scope, id) => ({
          OR: [{ fullName: 'нет такого' }, { AND: [{ id }, scope] }],
        }),
      ],
      [
        'AND: [OR: [AND: [id, scope]]]',
        (scope, id) => ({ AND: [{ OR: [{ AND: [{ id }, scope] }] }] }),
      ],
    ];

    it.each(combine)('%s', async (_name, build) => {
      const user = await createUser(prisma);
      const own = await createEmployee(prisma);
      const other = await createEmployee(prisma);
      const count = (roles: Role[], employeeId: string | null, id: string) => {
        const scope = ownEmployee(
          accessFor(roles, { userId: user.id, employeeId }),
        );
        // Ограничение по id не даёт записям других тестов повлиять на результат
        return prisma.employee.count({
          where: {
            AND: [{ id: { in: [own.id, other.id] } }, build(scope, id)],
          },
        });
      };

      expect(await count([Role.PERFORMER], null, own.id)).toBe(0);
      expect(await count([Role.ADMIN], own.id, own.id)).toBe(0);
      expect(await count([Role.PERFORMER], own.id, own.id)).toBe(1);
      expect(await count([Role.CEO], null, own.id)).toBeGreaterThan(0);
    });

    it.each(combine.filter(([name]) => name.includes('id')))(
      '%s: чужую запись нельзя открыть по id',
      async (_name, build) => {
        const user = await createUser(prisma);
        const own = await createEmployee(prisma);
        const other = await createEmployee(prisma);
        const access = accessFor([Role.PERFORMER], {
          userId: user.id,
          employeeId: own.id,
        });
        const scope = ownEmployee(access);

        expect(
          await prisma.employee.count({ where: build(scope, other.id) }),
        ).toBe(0);
      },
    );

    it('Prisma действительно отбрасывает пустой OR внутри AND', async () => {
      await createEmployee(prisma);

      expect(await prisma.employee.count({ where: { OR: [] } })).toBe(0);
      expect(
        await prisma.employee.count({ where: { AND: [{ OR: [] }] } }),
      ).toBeGreaterThan(0);
    });
  });

  /**
   * Сделок и проектов ещё нет. Шкала сложности — уже готовая таблица с направлением: по пять
   * уровней в каждом. «Своими» в этом тесте считаются первые два уровня.
   */
  describe('направления роли ограничивают выборку', () => {
    type Where = Prisma.ProjectComplexityLevelWhereInput;

    const ownLevels = (access: AccessContext, permission: Permission) =>
      scopeWhere<Where>(access, permission, {
        direction: (ids) => ({ directionId: { in: ids } }),
        scopes: { RESPONSIBLE: () => ({ level: { lte: 2 } }) },
      });

    const idOf = async (code: string) =>
      (await prisma.direction.findUniqueOrThrow({ where: { code } })).id;

    const visible = async (where: Where) =>
      (
        await prisma.projectComplexityLevel.findMany({
          where,
          select: { level: true, direction: { select: { code: true } } },
          orderBy: [{ direction: { code: 'asc' } }, { level: 'asc' }],
        })
      ).map(({ level, direction }) => `${direction.code}-${level}`);

    it('РОП видит своё только в своём направлении, даже вместе с поиском', async () => {
      const access = accessFor([Role.SALES_HEAD], {
        directionIds: [await idOf('ADWAVE')],
      });
      const scope = ownLevels(access, P.DEAL_READ);

      expect(await visible(scope)).toEqual(['ADWAVE-1', 'ADWAVE-2']);
      expect(
        await visible({
          OR: [
            { level: 99 },
            { AND: [{ directionId: await idOf('QAITADAN') }, scope] },
          ],
        }),
      ).toEqual([]);
    });

    it('в двух направлениях — своё в обоих, без направлений — ничего', async () => {
      const both = [await idOf('ADWAVE'), await idOf('QAITADAN')];

      expect(
        await visible(
          ownLevels(
            accessFor([Role.SALES_HEAD], { directionIds: both }),
            P.DEAL_READ,
          ),
        ),
      ).toEqual(['ADWAVE-1', 'ADWAVE-2', 'QAITADAN-1', 'QAITADAN-2']);
      expect(
        await visible(
          ownLevels(
            accessFor([Role.SALES_HEAD], { directionIds: [] }),
            P.DEAL_READ,
          ),
        ),
      ).toEqual([]);
    });

    it('CEO видит всё, а право на все записи в одном направлении — только его', async () => {
      expect(
        await visible(ownLevels(accessFor([Role.CEO]), P.DEAL_READ)),
      ).toHaveLength(10);
      expect(
        await visible(
          ownLevels(
            accessFor([Role.PERFORMER], {
              directionIds: [await idOf('QAITADAN')],
            }),
            P.CATALOG_READ,
          ),
        ),
      ).toEqual([1, 2, 3, 4, 5].map((level) => `QAITADAN-${level}`));
    });
  });

  it('БД не принимает email не в нижнем регистре и с пробелами (SEC-12)', async () => {
    for (const email of ['Upper@agency.kz', ' space@agency.kz']) {
      await expect(createUser(prisma, { email })).rejects.toThrow(
        /ck_users_email_normalized/,
      );
    }
  });

  it('с одной учётной записью можно связать только одного сотрудника', async () => {
    const user = await createUser(prisma);
    await createEmployee(prisma, { userId: user.id });

    await expect(
      createEmployee(prisma, { userId: user.id }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});
