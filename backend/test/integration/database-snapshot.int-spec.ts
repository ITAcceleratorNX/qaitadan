import { PrismaClient } from '@prisma/client';
import {
  type DatabaseSnapshot,
  compareSnapshots,
  takeSnapshot,
} from '../../src/cli/database-snapshot';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { createSnapshotProject } from '../support/factories';

describe('db:snapshot и db:verify (§8.3)', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;
  let before: DatabaseSnapshot;

  beforeEach(async () => {
    database = await createTestDatabase();
    prisma = new PrismaClient({ datasourceUrl: database.url });
    await createSnapshotProject(prisma);
    before = await takeSnapshot(prisma);
  });

  afterEach(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  it('считает строки и точные суммы денежных колонок', () => {
    expect(before.tables.project_scope_items).toEqual({
      rows: 2,
      sums: {
        planned_volume: '0',
        quantity: '2.000',
        total_price: '550000.00',
        unit_price: '550000.00',
      },
    });
    expect(before.tables).not.toHaveProperty('_prisma_migrations');
  });

  it('не содержит данных строк: только количества и суммы', () => {
    const serialized = JSON.stringify(before);

    expect(serialized).not.toContain('Test Client');
    expect(serialized).not.toContain('Test Employee');
  });

  it('без изменений проблем и замечаний нет', async () => {
    expect(compareSnapshots(before, await takeSnapshot(prisma))).toEqual({
      problems: [],
      notes: [],
    });
  });

  it('сообщает о потерянных строках', async () => {
    await prisma.projectScopeItem.deleteMany({
      where: { packageId: { not: null } },
    });

    const { problems } = compareSnapshots(before, await takeSnapshot(prisma));

    expect(problems).toContain('project_scope_items: lost 1 row(s)');
  });

  it('сообщает об изменении суммы без новых строк — даже на один тиын', async () => {
    await prisma.projectScopeItem.updateMany({
      where: { serviceId: { not: null } },
      data: { unitPrice: '150000.01' },
    });

    const { problems } = compareSnapshots(before, await takeSnapshot(prisma));

    expect(problems).toEqual([
      'project_scope_items.unit_price: sum 550000.00 -> 550000.01',
    ]);
  });

  it('новые строки и таблицы — замечания, а не проблемы', async () => {
    await createSnapshotProject(prisma);
    await prisma.$executeRaw`CREATE TABLE new_table (id int, amount numeric(14,2))`;

    const { problems, notes } = compareSnapshots(
      before,
      await takeSnapshot(prisma),
    );

    expect(problems).toEqual([]);
    expect(notes).toEqual(
      expect.arrayContaining([
        'projects: 1 new row(s)',
        'new_table: new table with 0 row(s)',
      ]),
    );
  });

  it('требует явно указать переименованную таблицу и сравнивает её данные', async () => {
    await prisma.$executeRaw`ALTER TABLE project_scope_items RENAME TO renamed_scope_items`;
    const after = await takeSnapshot(prisma);

    expect(compareSnapshots(before, after).problems).toEqual([
      expect.stringMatching(/^project_scope_items: table is missing/),
    ]);
    expect(
      compareSnapshots(before, after, {
        project_scope_items: 'renamed_scope_items',
      }).problems,
    ).toEqual([]);
  });

  it('сообщает об исчезнувшей денежной колонке', async () => {
    await prisma.$executeRaw`ALTER TABLE services DROP COLUMN unit_price`;

    const { problems } = compareSnapshots(before, await takeSnapshot(prisma));

    expect(problems).toEqual([
      'services.unit_price: numeric column is missing',
    ]);
  });
});
