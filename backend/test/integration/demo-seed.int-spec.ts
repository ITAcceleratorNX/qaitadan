import { PrismaClient } from '@prisma/client';
import { seedDemoData } from '../../prisma/demo-data';
import { verifyPassword } from '../../src/platform/security/password';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { createUser } from '../support/factories';

const ENV = {
  NODE_ENV: 'test',
  ADMIN_PASSWORD: 'seed-admin-password',
  DEMO_PASSWORD: 'seed-demo-password',
};

describe('Демо-seed (SEC-9)', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;

  beforeEach(async () => {
    database = await createTestDatabase();
    prisma = new PrismaClient({ datasourceUrl: database.url });
  });

  afterEach(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  async function counts() {
    return {
      users: await prisma.user.count(),
      employees: await prisma.employee.count(),
      services: await prisma.service.count(),
      packageItems: await prisma.packageItem.count(),
      projects: await prisma.project.count(),
    };
  }

  it('повторный запуск ничего не дублирует и не меняет пароль администратора', async () => {
    await seedDemoData(prisma, ENV);
    const before = await counts();
    await prisma.service.updateMany({ data: { unitPrice: '777.00' } });

    await seedDemoData(prisma, { ...ENV, ADMIN_PASSWORD: 'another-password' });

    expect(await counts()).toEqual(before);
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: 'admin@qaitadan.local' },
    });
    expect(await verifyPassword(ENV.ADMIN_PASSWORD, admin.passwordHash)).toBe(
      true,
    );
    const service = await prisma.service.findFirstOrThrow();
    expect(service.unitPrice.toFixed(2)).toBe('777.00');
  });

  it('не возвращает пароли в результате (он печатается в лог)', async () => {
    const result = JSON.stringify(await seedDemoData(prisma, ENV));

    expect(result).not.toContain(ENV.ADMIN_PASSWORD);
    expect(result).not.toContain(ENV.DEMO_PASSWORD);
  });

  it.each([undefined, 'production', 'staging'])(
    'не запускается при NODE_ENV=%s',
    async (nodeEnv) => {
      await expect(
        seedDemoData(prisma, { ...ENV, NODE_ENV: nodeEnv }),
      ).rejects.toThrow(/allowed only with NODE_ENV/);
      expect(await prisma.user.count()).toBe(0);
    },
  );

  it('требует пароли из окружения: значений по умолчанию в коде нет', async () => {
    await expect(
      seedDemoData(prisma, { ...ENV, DEMO_PASSWORD: undefined }),
    ).rejects.toThrow(/Set ADMIN_PASSWORD and DEMO_PASSWORD/);
  });

  it('отказывается работать с базой, где есть реальные пользователи', async () => {
    await createUser(prisma, { email: 'real.person@agency.kz' });

    await expect(seedDemoData(prisma, ENV)).rejects.toThrow(
      /looks like a real database/,
    );
    expect(await prisma.user.count()).toBe(1);

    await expect(
      seedDemoData(prisma, { ...ENV, SEED_FORCE: 'true' }),
    ).resolves.toMatchObject({ project: 'DEMO-SNAPSHOT' });
  });
});
