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
    expect(await prisma.workUnit.count()).toBe(7);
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
