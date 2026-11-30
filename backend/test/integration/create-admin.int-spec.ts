import { PrismaClient, Role } from '@prisma/client';
import { createAdmin } from '../../src/cli/create-admin';
import { verifyPassword } from '../../src/platform/security/password';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { createUser } from '../support/factories';

describe('CLI create-admin (SEC-9)', () => {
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

  it('создаёт администратора со случайным одноразовым паролем', async () => {
    const first = await createAdmin(prisma, {
      email: ' First.Admin@Agency.KZ ',
      fullName: 'Первый Администратор',
    });
    const second = await createAdmin(prisma, {
      email: 'second@agency.kz',
      fullName: 'Второй Администратор',
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: 'first.admin@agency.kz' },
    });
    expect(user).toMatchObject({ role: Role.ADMIN, isActive: true });
    expect(first.password).toHaveLength(24);
    expect(first.password).not.toBe(second.password);
    expect(user.passwordHash).not.toContain(first.password);
    expect(await verifyPassword(first.password, user.passwordHash)).toBe(true);
  });

  it('не меняет существующего пользователя, даже если регистр email другой', async () => {
    const existing = await createUser(prisma, {
      email: 'Mixed.Case@agency.kz',
      role: Role.SALES,
    });

    await expect(
      createAdmin(prisma, {
        email: 'mixed.case@AGENCY.kz',
        fullName: 'Захват аккаунта',
      }),
    ).rejects.toThrow(/already exists/);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: existing.id } }),
    ).toEqual(existing);
  });

  it.each([
    ['not-an-email', 'Имя Фамилия', /Invalid email/],
    ['ok@agency.kz', ' ', /Full name/],
  ])('проверяет входные данные: %p, %p', async (email, fullName, message) => {
    await expect(createAdmin(prisma, { email, fullName })).rejects.toThrow(
      message,
    );
  });
});
