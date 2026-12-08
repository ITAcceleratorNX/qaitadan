import { PrismaClient } from '@prisma/client';
import { type TestDatabase, createEmptyDatabase } from '../support/database';
import { applyMigrations } from '../support/migrations';

/**
 * Миграции настоящей командой `prisma migrate deploy` на пустой базе (§8 плана).
 *
 * До запуска схема собрана в одну базовую миграцию (решение №35). Следующая миграция,
 * которая меняет таблицу с рабочим экраном, добавляет сюда проверку сохранности:
 * `applyMigrations(url, { before: '<имя>' })`, записи, остальные миграции и сравнение.
 */
describe('Миграции на пустой базе (§8.3)', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;

  beforeAll(async () => {
    database = await createEmptyDatabase();
    applyMigrations(database.url);
    prisma = new PrismaClient({ datasourceUrl: database.url });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  it('применяются полностью', async () => {
    const [{ pending }] = await prisma.$queryRaw<[{ pending: bigint }]>`
      SELECT count(*) AS pending FROM "_prisma_migrations"
      WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL`;
    expect(pending).toBe(0n);
  });

  it('создают обязательные справочные значения без демо-данных', async () => {
    const directions = await prisma.direction.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        prolongationOwnerRole: { select: { code: true } },
        complexityLevels: {
          select: { level: true },
          orderBy: { level: 'asc' },
        },
      },
    });
    expect(
      directions.map((direction) => ({
        code: direction.code,
        owner: direction.prolongationOwnerRole.code,
        levels: direction.complexityLevels.map(({ level }) => level),
      })),
    ).toEqual([
      {
        code: 'QAITADAN',
        owner: 'OPERATIONS_MARKETER',
        levels: [1, 2, 3, 4, 5],
      },
      { code: 'ADWAVE', owner: 'TEAM_LEAD', levels: [1, 2, 3, 4, 5] },
    ]);

    expect(
      await prisma.dealLossReason.count({ where: { code: 'OTHER' } }),
    ).toBe(1);
    expect(
      await prisma.prolongationRefusalReason.count({
        where: { code: 'OTHER' },
      }),
    ).toBe(1);
    expect(await prisma.workUnit.count()).toBe(11);
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.employee.count()).toBe(0);
  });

  it('роль в проекте ссылается на специализацию с тем же кодом', async () => {
    const roles = await prisma.projectRole.findMany({
      select: { code: true, specialization: { select: { code: true } } },
    });
    expect(roles).toHaveLength(8);
    for (const role of roles) {
      if (role.specialization) expect(role.specialization.code).toBe(role.code);
    }
    expect(
      roles.filter((role) => role.specialization).map((role) => role.code),
    ).toEqual(
      expect.arrayContaining([
        'TARGETOLOGIST',
        'SMM',
        'DESIGNER',
        'VIDEOGRAPHER',
        'VIDEO_EDITOR',
        'WEB_DEVELOPER',
      ]),
    );
  });
});

describe('Миграция единиц работ и специализаций', () => {
  it('сохраняет дробные объёмы и ссылки существующих записей', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'work_units_specializations' });
      const unit = await prisma.workUnit.findUniqueOrThrow({
        where: { code: 'REELS' },
        select: { id: true },
      });
      const smm = await prisma.specialization.findUniqueOrThrow({
        where: { code: 'SMM' },
        select: { id: true },
      });
      const service = await prisma.service.create({
        data: {
          name: 'Старая услуга',
          unitPrice: '2',
          workUnitId: unit.id,
          baseVolume: '0.125',
        },
      });
      const employee = await prisma.employee.create({
        data: {
          fullName: 'Тестовый сотрудник',
          specializations: { create: { specializationId: smm.id } },
        },
      });

      applyMigrations(database.url);

      expect(
        await prisma.workUnit.findUniqueOrThrow({ where: { id: unit.id } }),
      ).toMatchObject({ code: 'REELS', quantityPrecision: 3 });
      const migratedService = await prisma.service.findUniqueOrThrow({
        where: { id: service.id },
      });
      expect(migratedService.workUnitId).toBe(unit.id);
      expect(migratedService.baseVolume?.toString()).toBe('0.125');
      expect(
        await prisma.specialization.findUniqueOrThrow({
          where: { id: smm.id },
          include: { directions: true, employees: true },
        }),
      ).toMatchObject({
        isSystem: true,
        directions: [],
        employees: [{ employeeId: employee.id }],
      });
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция версий каталожных цен', () => {
  it('переносит нулевые и дробные цены, сохраняет ручной пакет в архиве', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'catalog_prices_packages' });
      const service = await prisma.service.create({
        data: {
          name: 'До миграции',
          type: 'MONTHLY',
          billingUnit: 'месяц',
          unitPrice: '0',
        },
      });
      const pkg = await prisma.package.create({
        data: {
          name: 'Ручной до миграции',
          price: '123.45',
          items: {
            create: {
              source: 'MANUAL',
              name: 'Историческая строка',
              quantity: '1',
              unitPrice: '123.45',
              sortOrder: 0,
            },
          },
        },
      });
      applyMigrations(database.url);
      const price = await prisma.catalogPriceVersion.findFirstOrThrow({
        where: { serviceId: service.id },
      });
      expect(price.amount?.toFixed(2)).toBe('0.00');
      const packagePrice = await prisma.catalogPriceVersion.findFirstOrThrow({
        where: { packageId: pkg.id },
      });
      expect(packagePrice.amount?.toFixed(2)).toBe('123.45');
      const restored = await prisma.package.findUniqueOrThrow({
        where: { id: pkg.id },
        include: { items: true },
      });
      expect(restored).toMatchObject({
        isActive: false,
        items: [{ name: 'Историческая строка' }],
      });
      await expect(
        prisma.catalogPriceVersion.create({
          data: {
            serviceId: service.id,
            amount: '1',
            validFrom: price.validFrom,
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция контекстов нормативов', () => {
  it('сохраняет ID, суммы, периоды и ссылки прежних нормативов', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'capacity_norms_context' });
      const role = await prisma.projectRole.findUniqueOrThrow({
        where: { code: 'SMM' },
      });
      const unit = await prisma.workUnit.findUniqueOrThrow({
        where: { code: 'REELS' },
      });
      const id = '20261208-0000-4000-8000-000000000003';
      await prisma.$executeRaw`INSERT INTO capacity_norms (id, project_role_id, metric, work_unit_id, value, valid_from, valid_to, updated_at)
        VALUES (${id}::uuid, ${role.id}::uuid, 'UNITS_PER_MONTH', ${unit.id}::uuid, 30.125, '2020-01-01', '2020-12-31', CURRENT_TIMESTAMP)`;
      applyMigrations(database.url);
      const norm = await prisma.capacityNorm.findUniqueOrThrow({
        where: { id },
      });
      expect(norm).toMatchObject({
        projectRoleId: role.id,
        specializationId: role.specializationId,
        workUnitId: unit.id,
        context: 'EMPLOYEE',
        periodCount: 1,
        periodUnit: 'MONTH',
        minValue: null,
        maxValue: null,
        isActive: true,
      });
      expect(norm.value?.toString()).toBe('30.125');
      expect(norm.validFrom.toISOString().slice(0, 10)).toBe('2020-01-01');
      expect(norm.validTo?.toISOString().slice(0, 10)).toBe('2020-12-31');
      await expect(
        prisma.capacityNorm.create({
          data: {
            specializationId: role.specializationId,
            metric: 'UNITS_PER_MONTH',
            workUnitId: unit.id,
            value: '1',
            periodCount: 1,
            periodUnit: 'MONTH',
            validFrom: new Date('2020-01-01'),
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция базовых ставок', () => {
  it('сохраняет ID, область роли, суммы и даты дореформенной записи', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'base_rate_versions' });
      const role = await prisma.projectRole.findUniqueOrThrow({
        where: { code: 'SMM' },
        select: { id: true, specializationId: true },
      });
      const before = await prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO role_rate_cards
          (id, project_role_id, base_salary, planned_projects_per_person, rate_per_project, valid_from, valid_to, updated_at)
        VALUES (gen_random_uuid(), ${role.id}::uuid, 250000, 5, 50000, DATE '2026-01-01', DATE '2026-12-31', now())
        RETURNING id
      `;
      const inserted = before[0];
      if (!inserted) throw new Error('pre-migration row was not inserted');
      applyMigrations(database.url);
      const after = await prisma.roleRateCard.findUniqueOrThrow({
        where: { id: inserted.id },
      });
      expect(after).toMatchObject({
        id: inserted.id,
        projectRoleId: role.id,
        specializationId: role.specializationId,
        plannedProjectsPerPerson: 5,
      });
      expect(after.baseSalary?.toString()).toBe('250000');
      expect(after.ratePerProject?.toString()).toBe('50000');
      expect(after.validFrom.toISOString().slice(0, 10)).toBe('2026-01-01');
      expect(after.validTo?.toISOString().slice(0, 10)).toBe('2026-12-31');
      expect(after.reason).toBe('Миграция существующей базовой ставки');
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});
