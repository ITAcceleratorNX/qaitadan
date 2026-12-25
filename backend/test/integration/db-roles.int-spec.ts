import { PrismaClient } from '@prisma/client';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { createUser } from '../support/factories';
import { executeDbScript } from '../support/prisma-cli';

const PRIVILEGES = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'];

const DATA = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];

/** Таблицы, где у приложения меньше прав: новая таблица истории добавляется и сюда. */
const RUNTIME_EXCEPTIONS: Readonly<Record<string, readonly string[]>> = {
  catalog_price_versions: ['SELECT', 'INSERT'],
  capacity_norms: ['SELECT', 'INSERT'],
  role_rate_cards: ['SELECT', 'INSERT'],
  payment_terms: ['SELECT', 'INSERT'],
  payment_term_tiers: ['SELECT', 'INSERT'],
  role_rate_card_tiers: ['SELECT', 'INSERT'],
  economics_calculations: ['SELECT', 'INSERT'],
  economics_fot_lines: ['SELECT', 'INSERT'],
  accruals: ['SELECT', 'INSERT', 'UPDATE'],
  financial_parameter_sets: ['SELECT', 'INSERT', 'UPDATE'],
  accrual_periods: ['SELECT', 'INSERT', 'UPDATE'],
  work_calendar_months: ['SELECT', 'INSERT', 'DELETE'],
  task_status_history: ['SELECT', 'INSERT'],
  task_acceptances: ['SELECT', 'INSERT'],
  task_submissions: ['SELECT', 'INSERT'],
  task_submission_items: ['SELECT', 'INSERT'],
  task_submission_files: ['SELECT', 'INSERT'],
  task_comments: ['SELECT', 'INSERT'],
  tasks: ['SELECT', 'INSERT', 'UPDATE'],
  events: ['SELECT', 'INSERT', 'UPDATE'],
  communication_channels: ['SELECT', 'INSERT', 'UPDATE'],
  project_scope_items: ['SELECT', 'INSERT'],
  // UPDATE — только условия последнего отрезка
  project_assignment_terms: ['SELECT', 'INSERT'],
  assignment_pay_percents: ['SELECT', 'INSERT'],
  adwave_pay_schemes: ['SELECT', 'INSERT', 'UPDATE'],
  adwave_period_facts: ['SELECT', 'INSERT', 'UPDATE'],
  adwave_employee_terms: ['SELECT', 'INSERT'],
  adwave_employee_term_values: ['SELECT', 'INSERT'],
  adwave_assignment_rates: ['SELECT', 'INSERT'],
  adwave_transfers: ['SELECT', 'INSERT'],
  adwave_quality_evaluations: ['SELECT', 'INSERT', 'UPDATE'],
  adwave_opening_balances: ['SELECT', 'INSERT', 'UPDATE'],
  adwave_pay_adjustments: ['SELECT', 'INSERT'],
  // UPDATE — только статус, отметка «Нужен пересчёт» и замена; проверяется ниже
  adwave_payroll_runs: ['SELECT', 'INSERT'],
  adwave_payroll_employees: ['SELECT', 'INSERT'],
  adwave_payroll_items: ['SELECT', 'INSERT'],
  adwave_payroll_parts: ['SELECT', 'INSERT'],
  // UPDATE — только статус, версия и отметки утверждения и закрытия; проверяется ниже
  adwave_payroll_statements: ['SELECT', 'INSERT'],
  adwave_payroll_statement_versions: ['SELECT', 'INSERT'],
  adwave_payroll_statement_events: ['SELECT', 'INSERT'],
  adwave_payroll_carryovers: ['SELECT', 'INSERT'],
  adwave_payroll_refreshes: ['SELECT', 'INSERT', 'UPDATE'],
  adwave_payroll_changes: ['SELECT', 'INSERT'],
  idempotent_requests: ['SELECT', 'INSERT'],
  payroll_rule_sets: ['SELECT', 'INSERT', 'UPDATE'],
  // UPDATE — только статус запуска и отметки обработки изменений; проверяется ниже
  payroll_runs: ['SELECT', 'INSERT'],
  payroll_run_lines: ['SELECT', 'INSERT'],
  payroll_changes: ['SELECT', 'INSERT'],
  commission_confirmations: ['SELECT', 'INSERT'],
  salary_month_amounts: ['SELECT', 'INSERT'],
  salary_statement_directions: ['SELECT', 'INSERT'],
  // UPDATE — только статус, версия и отметки решений; проверяется ниже
  payroll_statements: ['SELECT', 'INSERT'],
  payroll_statement_versions: ['SELECT', 'INSERT'],
  payroll_statement_lines: ['SELECT', 'INSERT'],
  payroll_statement_events: ['SELECT', 'INSERT'],
  payroll_carryovers: ['SELECT', 'INSERT'],
  payroll_statement_corrections: ['SELECT', 'INSERT'],
  projects: ['SELECT', 'INSERT', 'UPDATE'],
  project_periods: ['SELECT', 'INSERT', 'UPDATE'],
  project_assignments: ['SELECT', 'INSERT', 'UPDATE'],
  project_strategy_sessions: ['SELECT', 'INSERT', 'UPDATE'],
  roles: ['SELECT', 'INSERT', 'UPDATE'],
  _prisma_migrations: ['SELECT'],
  // UPDATE — только для колонки changes, это проверяется отдельно
  audit_log: ['SELECT', 'INSERT'],
  deal_stage_history: ['SELECT', 'INSERT'],
  deal_notes: ['SELECT', 'INSERT'],
  proposal_confirmations: ['SELECT', 'INSERT'],
  documents: ['SELECT', 'INSERT'],
  document_contents: ['SELECT', 'INSERT'],
  proposal_document_info: ['SELECT', 'INSERT'],
  contract_reviews: ['SELECT', 'INSERT'],
  project_launch_events: ['SELECT', 'INSERT'],
  contract_templates: ['SELECT', 'INSERT'],
  contract_approvals: ['SELECT', 'INSERT'],
};

/** Здесь секреты. В users права даны на отдельные колонки. */
const HIDDEN_FROM_READONLY = ['auth_sessions', 'auth_throttles', 'users'];

describe('Роли PostgreSQL (SEC-10, infra/db)', () => {
  let database: TestDatabase;
  let admin: PrismaClient;
  let runtime: PrismaClient;

  beforeAll(async () => {
    database = await createTestDatabase();
    admin = new PrismaClient({ datasourceUrl: database.url });
    runtime = new PrismaClient({
      datasourceUrl: database.urlFor('app_runtime'),
    });
    await createUser(admin, { email: 'person@test.local' });
  });

  afterAll(async () => {
    await runtime.$disconnect();
    await admin.$disconnect();
    await database.drop();
  });

  /** Права роли на каждую таблицу базы. */
  async function tablePrivileges(role: string) {
    const rows = await admin.$queryRaw<
      { table: string; privileges: string[] }[]
    >`
      SELECT c.relname AS "table",
             array(
               SELECT p FROM unnest(${PRIVILEGES}::text[]) AS p
               WHERE has_table_privilege(${role}, c.oid, p)
             ) AS privileges
      FROM pg_class c
      WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace`;
    expect(rows.length).toBeGreaterThan(30);
    return Object.fromEntries(rows.map((r) => [r.table, r.privileges]));
  }

  const expectedFor = (
    actual: object,
    privilegesOf: (table: string) => readonly string[],
  ) =>
    Object.fromEntries(
      Object.keys(actual).map((table) => [table, privilegesOf(table)]),
    );

  it('приложение меняет данные, но не журнал и не историю миграций', async () => {
    const actual = await tablePrivileges('app_runtime');

    expect(actual).toEqual(
      expectedFor(actual, (table) => RUNTIME_EXCEPTIONS[table] ?? DATA),
    );
  });

  it('бэкап читает все таблицы и последовательности и ничего не меняет', async () => {
    const actual = await tablePrivileges('app_backup');

    expect(actual).toEqual(expectedFor(actual, () => ['SELECT']));
    const [sequences] = await admin.$queryRaw<{ unreadable: bigint }[]>`
      SELECT count(*) AS unreadable FROM pg_sequence
      WHERE NOT has_sequence_privilege('app_backup', seqrelid, 'SELECT')`;
    expect(sequences?.unreadable).toBe(0n);
  });

  it('аналитика только читает и не видит секретов, войти под ней нельзя', async () => {
    const actual = await tablePrivileges('app_readonly');

    expect(actual).toEqual(
      expectedFor(actual, (table) =>
        HIDDEN_FROM_READONLY.includes(table) ? [] : ['SELECT'],
      ),
    );
    const columns = await admin.$queryRaw<{ hidden: string }[]>`
      SELECT attname AS hidden FROM pg_attribute
      WHERE attrelid = 'users'::regclass AND attnum > 0 AND NOT attisdropped
        AND NOT has_column_privilege('app_readonly', attrelid, attnum, 'SELECT')`;
    expect(columns).toEqual([{ hidden: 'password_hash' }]);
    const [role] = await admin.$queryRaw<{ rolcanlogin: boolean }[]>`
      SELECT rolcanlogin FROM pg_roles WHERE rolname = 'app_readonly'`;
    expect(role?.rolcanlogin).toBe(false);
  });

  it('у ролей нет прав суперпользователя, создания баз, ролей и обхода политик', async () => {
    const roles = await admin.$queryRaw<{ rolname: string }[]>`
      SELECT rolname FROM pg_roles
      WHERE rolname LIKE 'app\_%'
        AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)`;

    expect(roles).toEqual([]);
  });

  it.each([
    'CREATE TABLE "stolen" ("id" int)',
    'ALTER TABLE "users" ADD COLUMN "x" int',
    'DROP TABLE "users"',
    'TRUNCATE "users" CASCADE',
    'CREATE SCHEMA "other"',
    'CREATE EXTENSION "hstore"',
    'DELETE FROM "audit_log"',
    `UPDATE "audit_log" SET "actor_user_id" = NULL`,
    `UPDATE "audit_log" SET "changes" = NULL, "reason" = NULL`,
    `UPDATE "_prisma_migrations" SET "finished_at" = NULL`,
    `UPDATE "adwave_payroll_runs" SET "totals" = '{}'`,
    `UPDATE "adwave_payroll_employees" SET "preliminary" = 0`,
    `UPDATE "adwave_pay_adjustments" SET "amount" = 1`,
    `UPDATE "adwave_payroll_statements" SET "month" = '2026-01-01'`,
    `UPDATE "adwave_payroll_statement_versions" SET "totals" = '{}'`,
    `DELETE FROM "adwave_payroll_statement_events"`,
    `UPDATE "adwave_payroll_carryovers" SET "amount" = 0`,
    `UPDATE "adwave_payroll_changes" SET "source_type" = 'X'`,
    `UPDATE "project_assignment_terms" SET "valid_from" = '2026-01-01'`,
    `DELETE FROM "project_assignment_terms"`,
    `DELETE FROM "adwave_payroll_refreshes"`,
    `UPDATE "payroll_runs" SET "result_hash" = 'x'`,
    `UPDATE "payroll_run_lines" SET "amount" = 0`,
    `UPDATE "payroll_changes" SET "source_id" = 'x'`,
    `UPDATE "commission_confirmations" SET "base_amount" = 1`,
    `DELETE FROM "salary_month_amounts"`,
    `UPDATE "salary_statement_directions" SET "reason" = 'x'`,
    `UPDATE "payroll_statements" SET "month" = '2026-01-01'`,
    `UPDATE "payroll_statement_versions" SET "totals" = '{}'`,
    `UPDATE "payroll_statement_lines" SET "amount" = 0`,
    `DELETE FROM "payroll_statement_events"`,
    `UPDATE "payroll_carryovers" SET "amount" = 0`,
    `DELETE FROM "payroll_statement_corrections"`,
    'SET ROLE app_migrator',
  ])('приложению запрещено: %s', async (statement) => {
    await expect(runtime.$executeRawUnsafe(statement)).rejects.toThrow(
      /permission denied|must be owner/,
    );
  });

  it('стереть данные в changes приложение может: это нужно обезличиванию', async () => {
    await expect(
      runtime.$executeRaw`UPDATE "audit_log" SET "changes" = '{}'`,
    ).resolves.toBe(0);
  });

  it('у запуска расчёта AdWave приложение меняет только статус и отметку пересчёта', async () => {
    await expect(
      runtime.$executeRaw`UPDATE "adwave_payroll_runs" SET "status" = 'SUPERSEDED', "stale_at" = now(), "superseded_by_id" = "id", "version" = "version" + 1`,
    ).resolves.toBe(0);
  });

  it('у ведомости AdWave приложение меняет только статус, версию и отметки решений', async () => {
    await expect(
      runtime.$executeRaw`UPDATE "adwave_payroll_statements" SET "status" = 'CLOSED', "revision" = 2, "run_id" = "run_id", "approved_by_id" = NULL, "approved_at" = NULL, "closed_by_id" = NULL, "closed_at" = NULL, "version" = "version" + 1`,
    ).resolves.toBe(0);
  });

  it('у запуска Production меняются только статус и время проверки, у изменения — отметки обработки', async () => {
    await expect(
      runtime.$executeRaw`UPDATE "payroll_runs" SET "status" = 'SUPERSEDED', "superseded_at" = now(), "refreshed_at" = now()`,
    ).resolves.toBe(0);
    await expect(
      runtime.$executeRaw`UPDATE "payroll_changes" SET "handled_at" = now(), "attempts" = 1, "next_attempt_at" = now(), "error_code" = NULL`,
    ).resolves.toBe(0);
  });

  it('у ведомости Production меняются только статус, версия и отметки решений', async () => {
    await expect(
      runtime.$executeRaw`UPDATE "payroll_statements" SET "status" = 'ON_REVIEW', "revision" = 2, "approved_by_id" = NULL, "approved_at" = NULL, "closed_by_id" = NULL, "closed_at" = NULL, "version" = "version" + 1, "updated_at" = now()`,
    ).resolves.toBe(0);
  });

  it('у зависшего запроса приложения есть предел времени', async () => {
    const [settings] = await runtime.$queryRaw<
      { statement: string; lock: string; idle: string }[]
    >`
      SELECT current_setting('statement_timeout') AS statement,
             current_setting('lock_timeout') AS lock,
             current_setting('idle_in_transaction_session_timeout') AS idle`;

    expect(settings).toEqual({ statement: '30s', lock: '10s', idle: '1min' });
  });

  it('в базе другого владельца внешние ключи проверяются', async () => {
    const [owner] = await admin.$queryRaw<{ name: string }[]>`
      SELECT pg_get_userbyid(datdba) AS name FROM pg_database
      WHERE datname = current_database()`;
    expect(owner?.name).not.toBe('app_migrator');

    const { id } = await runtime.employee.create({
      data: { fullName: 'Айгуль' },
      select: { id: true },
    });
    await expect(
      runtime.paymentTerm.create({
        data: {
          employeeId: id,
          scheme: 'FIXED',
          fixedAmount: '1',
          validFrom: new Date('2026-01-01'),
        },
      }),
    ).resolves.toMatchObject({ employeeId: id });
  });

  it('историю цен нельзя переписать или удалить; можно закрыть период', async () => {
    const service = await admin.service.create({
      data: { name: 'История прав', type: 'MONTHLY', billingUnit: 'месяц' },
    });
    const price = await runtime.catalogPriceVersion.create({
      data: {
        serviceId: service.id,
        amount: '10.01',
        validFrom: new Date('2020-01-01'),
      },
    });
    await expect(
      runtime.catalogPriceVersion.update({
        where: { id: price.id },
        data: { amount: '20' },
      }),
    ).rejects.toThrow('permission denied');
    await expect(
      runtime.catalogPriceVersion.delete({ where: { id: price.id } }),
    ).rejects.toThrow('permission denied');
    await expect(
      runtime.catalogPriceVersion.update({
        where: { id: price.id },
        data: { validTo: new Date('2020-12-31') },
      }),
    ).resolves.toMatchObject({ amount: price.amount });
  });

  it('нормативы нельзя переписывать или удалять, период можно закрыть', async () => {
    const role = await admin.projectRole.findUniqueOrThrow({
      where: { code: 'SMM' },
    });
    const norm = await runtime.capacityNorm.create({
      data: {
        projectRoleId: role.id,
        metric: 'MAX_ACTIVE_PROJECTS',
        value: '5',
        validFrom: new Date('2020-01-01'),
      },
    });
    await expect(
      runtime.capacityNorm.update({
        where: { id: norm.id },
        data: { value: '9' },
      }),
    ).rejects.toThrow('permission denied');
    await expect(
      runtime.capacityNorm.delete({ where: { id: norm.id } }),
    ).rejects.toThrow('permission denied');
    await expect(
      runtime.capacityNorm.update({
        where: { id: norm.id },
        data: { validTo: new Date('2020-12-31') },
      }),
    ).resolves.toMatchObject({ value: norm.value });
  });

  it('после миграции права выдаются заново: новая таблица доступна, ручные правки сняты', async () => {
    const migratorUrl = database.urlFor('app_migrator');
    const migrator = new PrismaClient({ datasourceUrl: migratorUrl });
    try {
      await migrator.$executeRawUnsafe('CREATE TABLE "new_table" ("id" int)');
      await migrator.$executeRawUnsafe(
        'GRANT DELETE, UPDATE ("reason") ON "audit_log" TO app_runtime',
      );
      await migrator.$executeRawUnsafe(
        'GRANT SELECT ("password_hash") ON "users" TO app_readonly',
      );
      await migrator.$executeRawUnsafe('GRANT SELECT ON "users" TO PUBLIC');
    } finally {
      await migrator.$disconnect();
    }

    executeDbScript(migratorUrl, 'grants.sql');

    expect(await tablePrivileges('app_runtime')).toMatchObject({
      new_table: DATA,
      audit_log: ['SELECT', 'INSERT'],
    });
    await expect(
      runtime.$executeRaw`UPDATE "audit_log" SET "reason" = NULL`,
    ).rejects.toThrow('permission denied');
    const [readonly] = await admin.$queryRaw<{ seesHash: boolean }[]>`
      SELECT has_column_privilege(
        'app_readonly', 'users', 'password_hash', 'SELECT'
      ) AS "seesHash"`;
    expect(readonly?.seesHash).toBe(false);
  });
});
