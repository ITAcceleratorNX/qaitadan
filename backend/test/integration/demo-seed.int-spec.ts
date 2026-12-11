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
      tasks: await prisma.task.count(),
      clients: await prisma.client.count(),
      deals: await prisma.deal.count(),
      lostDeals: await prisma.deal.count({ where: { status: 'LOST' } }),
      dealNotes: await prisma.dealNote.count(),
      events: await prisma.event.count(),
      submissions: await prisma.taskSubmission.count(),
      calendarDays: await prisma.workCalendarDay.count(),
      calendarMonths: await prisma.workCalendarMonth.count(),
    };
  }

  it('повторный запуск ничего не дублирует и не меняет пароль администратора', async () => {
    await seedDemoData(prisma, ENV);
    const before = await counts();
    // Задачи монтажёра (2) и SMM-специалиста (3): две сданы на проверку
    expect(before).toMatchObject({ tasks: 5, submissions: 2 });
    // Продажи: 10 клиентов демо-воронки и 2 клиента демо-проектов, 14 сделок, 2 отказа
    expect(before).toMatchObject({
      clients: 12,
      deals: 14,
      lostDeals: 2,
      dealNotes: 8,
      events: 5,
    });
    // Календарь 2026: прошедшие месяцы подтверждены (триггер сверил рабочие дни)
    expect(before).toMatchObject({ calendarDays: 15, calendarMonths: 11 });
    expect(
      await prisma.workCalendarMonth.findUniqueOrThrow({
        where: { month: new Date('2026-03-01') },
      }),
    ).toMatchObject({ workingDays: 18 });
    await prisma.service.updateMany({ data: { unitPrice: '777.00' } });
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: 'Координатор клиентского сервиса (демо)' },
      include: { grants: true },
    });
    expect(role).toMatchObject({
      isSystem: false,
      code: null,
      directionMode: 'ALL',
    });
    expect(role.grants).toHaveLength(2);
    const name = 'Координатор клиентского сервиса (переименован)';
    await prisma.role.update({ where: { id: role.id }, data: { name } });

    await seedDemoData(prisma, { ...ENV, ADMIN_PASSWORD: 'another-password' });

    expect(await counts()).toEqual(before);
    expect(
      await prisma.role.findUnique({ where: { name: role.name } }),
    ).toBeNull();
    expect(
      await prisma.role.findUnique({ where: { id: role.id } }),
    ).toMatchObject({ name });
    const events = await prisma.auditLog.findMany({
      where: { entityType: 'Role', entityId: role.id },
    });
    expect(events).toMatchObject([
      {
        action: 'CREATE',
        reason: 'Демо-данные для приёмки настраиваемых ролей (PR-R6)',
        changes: {
          grants: {
            from: null,
            to: [
              { resource: 'clients', level: 'READ', scope: 'ALL' },
              { resource: 'catalog', level: 'READ', scope: 'ALL' },
            ],
          },
        },
      },
    ]);
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: 'admin@qaitadan.local' },
    });
    expect(await verifyPassword(ENV.ADMIN_PASSWORD, admin.passwordHash)).toBe(
      true,
    );
    const service = await prisma.service.findFirstOrThrow();
    expect(service.unitPrice?.toFixed(2)).toBe('777.00');
    // Демо-проекты обоих направлений, каждый с участником
    const projects = await prisma.project.findMany({
      where: { code: { in: ['DEMO-SNAPSHOT', 'DEMO-ADWAVE'] } },
      select: {
        code: true,
        direction: { select: { code: true } },
        _count: { select: { assignments: true } },
      },
      orderBy: { code: 'asc' },
    });
    expect(projects).toEqual([
      {
        code: 'DEMO-ADWAVE',
        direction: { code: 'ADWAVE' },
        _count: { assignments: 1 },
      },
      {
        code: 'DEMO-SNAPSHOT',
        direction: { code: 'QAITADAN' },
        _count: { assignments: 1 },
      },
    ]);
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
