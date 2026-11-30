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
    expect(before.tables.project_services).toEqual({
      rows: 1,
      sums: {
        quantity: '1.00',
        total_price: '150000.00',
        unit_price: '150000.00',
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
    await prisma.projectPackage.deleteMany();

    const { problems } = compareSnapshots(before, await takeSnapshot(prisma));

    expect(problems).toContain('project_packages: lost 1 row(s)');
  });

  it('сообщает об изменении суммы без новых строк — даже на один тиын', async () => {
    await prisma.projectService.updateMany({
      data: { unitPrice: '150000.01' },
    });

    const { problems } = compareSnapshots(before, await takeSnapshot(prisma));

    expect(problems).toEqual([
      'project_services.unit_price: sum 150000.00 -> 150000.01',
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
    await prisma.$executeRaw`ALTER TABLE project_services RENAME TO project_scope_items`;
    const after = await takeSnapshot(prisma);

    expect(compareSnapshots(before, after).problems).toEqual([
      expect.stringMatching(/^project_services: table is missing/),
    ]);
    expect(
      compareSnapshots(before, after, {
        project_services: 'project_scope_items',
      }).problems,
    ).toEqual([]);
  });

  it('сообщает об исчезнувшей денежной колонке', async () => {
    await prisma.$executeRaw`ALTER TABLE employees DROP COLUMN base_rate`;

    const { problems } = compareSnapshots(before, await takeSnapshot(prisma));

    expect(problems).toEqual([
      'employees.base_rate: numeric column is missing',
    ]);
  });
});
