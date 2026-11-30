import { PrismaClient, Role } from '@prisma/client';
import { createBootstrapUser } from '../../src/cli/create-user';
import { verifyPassword } from '../../src/platform/security/password';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { createUser } from '../support/factories';

describe('CLI create-user (SEC-9, §8.3)', () => {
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
    const first = await createBootstrapUser(prisma, {
      role: 'ADMIN',
      email: ' First.Admin@Agency.KZ ',
      fullName: 'Первый Администратор',
    });
    const second = await createBootstrapUser(prisma, {
      role: 'ADMIN',
      email: 'second@agency.kz',
      fullName: 'Второй Администратор',
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: 'first.admin@agency.kz' },
      include: { roles: true },
    });
    expect(user.isActive).toBe(true);
    const hoursLeft =
      ((user.temporaryPasswordExpiresAt?.getTime() ?? 0) - Date.now()) /
      3_600_000;
    expect(hoursLeft).toBeGreaterThan(71);
    expect(hoursLeft).toBeLessThanOrEqual(72);
    expect(user.roles.map(({ role }) => role)).toEqual([Role.ADMIN]);
    expect(first.password).toHaveLength(24);
    expect(first.password).not.toBe(second.password);
    expect(user.passwordHash).not.toContain(first.password);
    expect(await verifyPassword(first.password, user.passwordHash)).toBe(true);
  });

  it('не меняет существующего пользователя, даже если регистр email другой', async () => {
    const existing = await createUser(prisma, {
      email: 'mixed.case@agency.kz',
    });

    await expect(
      createBootstrapUser(prisma, {
        role: 'CEO',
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
    await expect(
      createBootstrapUser(prisma, { role: 'ADMIN', email, fullName }),
    ).rejects.toThrow(message);
  });

  it('создаёт первого CEO и записывает это в журнал без пароля', async () => {
    const { password, role } = await createBootstrapUser(prisma, {
      role: 'CEO',
      email: 'ceo@agency.kz',
      fullName: 'Первый CEO',
    });

    const ceo = await prisma.user.findUniqueOrThrow({
      where: { email: 'ceo@agency.kz' },
      include: { roles: true },
    });
    expect(role).toBe(Role.CEO);
    expect(ceo.roles.map((r) => r.role)).toEqual([Role.CEO]);
    const entries = await prisma.auditLog.findMany({
      where: { entityType: 'User', entityId: ceo.id },
    });
    expect(entries).toEqual([
      expect.objectContaining({ action: 'CREATE', actorUserId: null }),
    ]);
    const changes = JSON.stringify(entries[0]?.changes);
    expect(changes).toContain('"roles"');
    expect(changes).toContain('CEO');
    expect(changes).not.toContain(password);
    expect(changes).not.toContain('passwordHash');
  });

  it.each(['FINANCIER', 'OPERATIONS_DIRECTOR', 'ceo', ''])(
    'не создаёт пользователя с другой ролью: %p',
    async (role) => {
      const before = await prisma.user.count();

      await expect(
        createBootstrapUser(prisma, {
          role,
          email: 'other@agency.kz',
          fullName: 'Другая роль',
        }),
      ).rejects.toThrow('Role must be one of: ADMIN, CEO');
      expect(await prisma.user.count()).toBe(before);
    },
  );
});
