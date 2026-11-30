import { type Prisma, PrismaClient, Role } from '@prisma/client';
import { AccessContext, P, scopeWhere } from '../../src/access/policy';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { createEmployee, createUser } from '../support/factories';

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

  // Справочник сотрудников — самая простая таблица, где есть «свои» записи
  const visibleIds = async (access: AccessContext) => {
    const employees = await prisma.employee.findMany({
      where: scopeWhere<Prisma.EmployeeWhereInput>(access, P.ACCRUAL_READ, {
        SELF: ({ employeeId }) => (employeeId ? { id: employeeId } : null),
      }),
      select: { id: true },
    });
    return employees.map(({ id }) => id);
  };

  it('ALL видит всё, SELF — только своё, без области или сотрудника — ничего', async () => {
    const user = await createUser(prisma);
    const own = await createEmployee(prisma);
    const other = await createEmployee(prisma);
    const context = (roles: Role[], employeeId: string | null) =>
      new AccessContext(user.id, roles, employeeId);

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
        const scope = scopeWhere<Where>(
          new AccessContext(user.id, roles, employeeId),
          P.ACCRUAL_READ,
          {
            SELF: (access) =>
              access.employeeId ? { id: access.employeeId } : null,
          },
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
        const access = new AccessContext(user.id, [Role.PERFORMER], own.id);
        const scope = scopeWhere<Where>(access, P.ACCRUAL_READ, {
          SELF: ({ employeeId }) => (employeeId ? { id: employeeId } : null),
        });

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
