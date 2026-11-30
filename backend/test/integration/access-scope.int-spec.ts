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
      where: scopeWhere<Prisma.EmployeeWhereInput>(
        access,
        P.COMPENSATION_READ,
        { SELF: ({ employeeId }) => (employeeId ? { id: employeeId } : null) },
      ),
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
    // Условий нет — Prisma обязана вернуть пустой результат, а не всю таблицу
    expect(await visibleIds(context([Role.PERFORMER], null))).toEqual([]);
    expect(await visibleIds(context([Role.ADMIN], own.id))).toEqual([]);
    expect(await visibleIds(context([], own.id))).toEqual([]);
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
