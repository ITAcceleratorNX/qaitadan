import {
  checkWorkPreservedByFinance,
  checkFinanceGuard,
} from './finance-migration-checks';
import { checkProjectsPreservedByWork } from './work-migration-checks';
import {
  LEGACY_PROJECT_TABLES,
  checkProjectMigrationGuard,
  checkDocumentsPreservedByProjects,
} from './project-migration-checks';
import {
  checkDocumentMigrationGuard,
  checkSalesPreservedByDocuments,
} from './document-migration-checks';
import { PrismaClient } from '@prisma/client';
import { type TestDatabase, createEmptyDatabase } from '../support/database';
import { applyMigrations } from '../support/migrations';

import {
  checkSalesMigrationGuard,
  checkSalesMigrationRename,
} from './sales-migration-checks';

type Row = Record<string, unknown>;

/** Таблицы с рабочими экранами: их записи миграции обязаны сохранить (§8.2 плана). */
const PRESERVED_TABLES = [
  'users',
  'employees',
  'specializations',
  'employee_specializations',
  'services',
  'packages',
  'package_items',
] as const;

/**
 * Колонки, которые миграции намеренно меняют или переносят: они проверяются отдельно.
 * Всё остальное должно совпасть полностью. Новый перенос — новая строка здесь и проверка ниже.
 */
const TRANSFORMED_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  users: ['role', 'email'],
  employees: ['base_rate', 'rate_unit'],
};
const TIMESTAMP_COLUMNS = ['created_at', 'updated_at'];

/** Сколько записей добавляют сами миграции. SMM уже есть: ей достаётся код, а не дубликат. */
const ADDED_ROWS: Readonly<Record<string, number>> = { specializations: 5 };

const ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const SALES_ID = '00000000-0000-4000-8000-000000000002';
const LEAD_ID = '00000000-0000-4000-8000-000000000003';
const EMPLOYEE_ID = '00000000-0000-4000-8000-000000000010';
const PER_PROJECT_ID = '00000000-0000-4000-8000-000000000011';
const MANUAL_ID = '00000000-0000-4000-8000-000000000012';
const NO_RATE_ID = '00000000-0000-4000-8000-000000000013';
const SPECIALIZATION_ID = '00000000-0000-4000-8000-000000000020';
const SERVICE_ID = '00000000-0000-4000-8000-000000000030';
const PACKAGE_ID = '00000000-0000-4000-8000-000000000040';
/** В UTC ещё 20 ноября, в Алматы уже 21-е. */
const CREATED_AT = '2026-11-20 20:30:00.123';

describe('Миграции ТЗ №1 на базе с данными (§8.2, критерий ТЗ §10)', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;

  beforeEach(async () => {
    database = await createEmptyDatabase();
    prisma = new PrismaClient({ datasourceUrl: database.url });
  });

  afterEach(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  /** Новое подключение: после смены схемы кеш планов старого недействителен. */
  async function reconnect(): Promise<void> {
    await prisma.$disconnect();
    prisma = new PrismaClient({ datasourceUrl: database.url });
  }

  async function readTable(table: string): Promise<Row[]> {
    const rows = await prisma.$queryRawUnsafe<{ row: Row }[]>(
      `SELECT to_jsonb(t) AS row FROM "${table}" t`,
    );
    return rows.map(({ row }) => row);
  }

  async function insertUser(id: string, email: string, role: string) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO users (id, email, password_hash, full_name, role, created_at, updated_at)
       VALUES ('${id}', '${email}', 'hash-${id}', 'User ${email}', '${role}', '${CREATED_AT}', '${CREATED_AT}')`,
    );
  }

  async function insertEmployee(
    id: string,
    baseRate: string,
    rateUnit: string,
  ) {
    await prisma.$executeRaw`
      INSERT INTO employees (id, full_name, base_rate, rate_unit, created_at, updated_at)
      VALUES (${id}::uuid, ${`Сотрудник ${rateUnit}`}, ${baseRate}::numeric, ${rateUnit},
              ${CREATED_AT}::timestamp, ${CREATED_AT}::timestamp)`;
  }

  async function insertRecordsBeforeTz01(): Promise<void> {
    await insertUser(ADMIN_ID, 'Admin.Person@Agency.kz', 'ADMIN');
    await insertUser(SALES_ID, 'sales@agency.kz', 'SALES');
    await insertUser(LEAD_ID, 'lead@agency.kz', 'TEAM_LEAD');
    const statements = [
      `INSERT INTO specializations (id, name) VALUES ('${SPECIALIZATION_ID}', 'SMM')`,
      `INSERT INTO employees (id, full_name, category, position, email, phone, base_rate, rate_unit, manager_user_id, notes, created_at, updated_at)
       VALUES ('${EMPLOYEE_ID}', 'Айгуль Нурланова', 'STAFF', 'SMM-специалист', 'aigul@agency.kz', '+7 700 000 00 00',
               250000.55, 'месяц', '${ADMIN_ID}', 'Заметка', '${CREATED_AT}', '${CREATED_AT}')`,
      `INSERT INTO employee_specializations (employee_id, specialization_id) VALUES ('${EMPLOYEE_ID}', '${SPECIALIZATION_ID}')`,
      `INSERT INTO services (id, name, type, unit_price, responsible_employee_id, valid_from, updated_at)
       VALUES ('${SERVICE_ID}', 'SMM-ведение', 'MONTHLY', 150000.10, '${EMPLOYEE_ID}', '2026-01-01', '${CREATED_AT}')`,
      `INSERT INTO packages (id, name, price, responsible_employee_id, updated_at)
       VALUES ('${PACKAGE_ID}', 'Старт SMM', 400000.99, '${EMPLOYEE_ID}', '${CREATED_AT}')`,
      `INSERT INTO package_items (id, package_id, source, service_id, name, unit_price, updated_at)
       VALUES (gen_random_uuid(), '${PACKAGE_ID}', 'CATALOG', '${SERVICE_ID}', 'SMM в пакете', 160000.01, '${CREATED_AT}')`,
    ];
    for (const statement of statements) {
      await prisma.$executeRawUnsafe(statement);
    }
    await insertEmployee(PER_PROJECT_ID, '180000', ' Проект ');
    await insertEmployee(MANUAL_ID, '7000.5', 'за ролик');
    await insertEmployee(NO_RATE_ID, '0', 'месяц');
  }

  /** Старые записи со всеми миграциями после них. */
  async function migrateOldRecords(): Promise<Map<string, Row[]>> {
    applyMigrations(database.url, { before: 'tz01_02_platform' });
    await insertRecordsBeforeTz01();
    const before = new Map<string, Row[]>();
    for (const table of PRESERVED_TABLES) {
      const rows = await readTable(table);
      expect(rows.length).toBeGreaterThan(0);
      before.set(table, rows);
    }

    applyMigrations(database.url);
    await reconnect();
    return before;
  }

  it.each(LEGACY_PROJECT_TABLES)(
    'предохранитель PR-5: %s не теряет записи',
    async (table) => {
      await checkProjectMigrationGuard(database.url, prisma, table);
    },
  );
  it('PR-7 сохраняет работу, приёмки, календарь и каналы', async () => {
    await checkWorkPreservedByFinance(database.url, prisma);
  });
  it('PR-7 останавливается до DDL при непустых старых начислениях', async () => {
    await checkFinanceGuard(database.url, prisma);
  });

  it('PR-6 сохраняет проекты, периоды, снимки и команды', async () => {
    await checkProjectsPreservedByWork(database.url, prisma);
  });

  it('PR-5 сохраняет данные продаж, договоров и снимков', async () => {
    await checkDocumentsPreservedByProjects(database.url, prisma);
  });

  it('сохраняют записи всех таблиц с рабочими экранами и переносят роли', async () => {
    const before = await migrateOldRecords();

    for (const [table, oldRows] of before) {
      const changed = new Set([
        ...TIMESTAMP_COLUMNS,
        ...(TRANSFORMED_COLUMNS[table] ?? []),
      ]);
      const newRows = await readTable(table);
      expect(newRows).toHaveLength(oldRows.length + (ADDED_ROWS[table] ?? 0));
      for (const row of oldRows) {
        const unchanged = Object.fromEntries(
          Object.entries(row).filter(([column]) => !changed.has(column)),
        );
        expect(newRows).toContainEqual(expect.objectContaining(unchanged));
      }
    }

    const users = await prisma.user.findMany({
      orderBy: { id: 'asc' },
      include: {
        roles: {
          include: { directions: { include: { direction: true } } },
        },
      },
    });
    expect(
      users.map(({ email, roles, createdAt }) => ({
        email,
        roles: roles.map(({ role, grantedById, directions }) => ({
          role,
          grantedById,
          directions: directions.map(({ direction }) => direction.code).sort(),
        })),
        createdAt: createdAt.toISOString(),
      })),
    ).toEqual([
      {
        email: 'admin.person@agency.kz',
        roles: [{ role: 'ADMIN', grantedById: null, directions: [] }],
        createdAt: '2026-11-20T20:30:00.123Z',
      },
      {
        email: 'sales@agency.kz',
        roles: [{ role: 'SALES', grantedById: null, directions: [] }],
        createdAt: '2026-11-20T20:30:00.123Z',
      },
      {
        email: 'lead@agency.kz',
        // Права не сузились: роль получила все направления
        roles: [
          {
            role: 'TEAM_LEAD',
            grantedById: null,
            directions: ['ADWAVE', 'QAITADAN'],
          },
        ],
        createdAt: '2026-11-20T20:30:00.123Z',
      },
    ]);
  });

  it('ставки становятся базовыми условиями оплаты с даты создания сотрудника в Алматы', async () => {
    await migrateOldRecords();

    const terms = await prisma.paymentTerm.findMany({
      omit: { id: true, createdAt: true, updatedAt: true },
      orderBy: { employeeId: 'asc' },
    });
    const common = {
      assignmentId: null,
      unitRate: null,
      workUnitId: null,
      currency: 'KZT',
      validFrom: '2026-11-21',
      validTo: null,
    };
    expect(
      terms.map((term) => ({
        ...term,
        fixedAmount: term.fixedAmount?.toFixed(2) ?? null,
        perProjectAmount: term.perProjectAmount?.toFixed(2) ?? null,
        validFrom: term.validFrom.toISOString().slice(0, 10),
      })),
    ).toEqual([
      {
        ...common,
        employeeId: EMPLOYEE_ID,
        scheme: 'FIXED',
        fixedAmount: '250000.55',
        perProjectAmount: null,
        comment: null,
        createdById: null,
      },
      {
        ...common,
        employeeId: PER_PROJECT_ID,
        scheme: 'PER_PROJECT',
        fixedAmount: null,
        perProjectAmount: '180000.00',
        comment: null,
        createdById: null,
      },
      {
        ...common,
        employeeId: MANUAL_ID,
        scheme: 'MANUAL',
        fixedAmount: '7000.50',
        perProjectAmount: null,
        comment: 'Единица ставки: за ролик',
        createdById: null,
      },
      // У NO_RATE_ID ставка не указана (0), поэтому условий нет
    ]);
  });

  it('существующая специализация получает код и остаётся у сотрудника', async () => {
    await migrateOldRecords();

    const employee = await prisma.employee.findUniqueOrThrow({
      where: { id: EMPLOYEE_ID },
      include: { specializations: { include: { specialization: true } } },
    });

    expect(
      employee.specializations.map(({ specialization }) => specialization),
    ).toEqual([
      expect.objectContaining({
        id: SPECIALIZATION_ID,
        name: 'SMM',
        code: 'SMM',
        isActive: true,
      }),
    ]);
  });

  it('останавливаются на email, которые отличаются только регистром, и ничего не меняют', async () => {
    applyMigrations(database.url, { before: 'tz01_04_identity' });
    await insertUser(ADMIN_ID, 'Same@agency.kz', 'ADMIN');
    await insertUser(SALES_ID, 'same@agency.kz', 'SALES');
    const before = await readTable('users');

    expect(() => {
      applyMigrations(database.url);
    }).toThrow(/resolve duplicates before migrating/);
    await reconnect();

    expect(await readTable('users')).toEqual(before);
    const [table] = await prisma.$queryRaw<{ present: boolean }[]>`
      SELECT to_regclass('public.user_roles') IS NOT NULL AS present`;
    expect(table?.present).toBe(false);
  });
  it('продажи: предохранитель не удаляет непустые contacts', async () => {
    await checkSalesMigrationGuard(database.url, prisma);
  });

  it('продажи: БИН/ИИН сохраняется при переименовании inn', async () => {
    await checkSalesMigrationRename(database.url, prisma);
  });
  it.each(['contracts', 'documents'] as const)(
    'документы: предохранитель сохраняет непустые %s',
    async (table) => {
      await checkDocumentMigrationGuard(database.url, prisma, table);
    },
  );
  it('документы: сделки, КП и клиенты сохраняются без изменений', async () => {
    await checkSalesPreservedByDocuments(database.url, prisma);
  });
});
