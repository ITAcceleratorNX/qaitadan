import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { applyMigrations } from '../support/migrations';
import { schemaWorkFixture } from '../support/work-schema';
const TABLES = [
  'employees',
  'clients',
  'deals',
  'contracts',
  'contract_versions',
  'contract_items',
  'projects',
  'project_periods',
  'project_scope_items',
  'project_assignments',
  'project_scope_item_assignments',
  'payment_terms',
  'tasks',
  'task_status_history',
  'task_acceptances',
  'events',
  'event_participants',
  'communication_channels',
] as const;
async function rows(db: PrismaClient) {
  const result = new Map<string, readonly string[]>();
  for (const table of TABLES) {
    const records = await db.$queryRawUnsafe<{ value: string }[]>(
      `SELECT row_to_json(t)::text AS value FROM "${table}" t ORDER BY row_to_json(t)::text`,
    );
    result.set(
      table,
      records.map((r) => r.value),
    );
  }
  return result;
}
export async function checkWorkPreservedByFinance(
  url: string,
  db: PrismaClient,
) {
  applyMigrations(url, { before: 'tz01_11_finance' });
  const f = await schemaWorkFixture(db);
  const task = await db.task.create({
    data: {
      title: 'Работа до финансовой миграции',
      projectId: f.project.id,
      projectPeriodId: f.period.id,
      workUnitId: f.unit.id,
      assigneeEmployeeId: f.employee.id,
      assignerUserId: f.author,
      createdById: f.author,
      updatedById: f.author,
    },
  });
  await db.taskStatusHistory.create({
    data: {
      taskId: task.id,
      seqNo: 1,
      toStatus: 'ASSIGNED',
      changedById: f.author,
      changedAt: new Date(),
    },
  });
  await db.task.update({
    where: { id: task.id },
    data: { status: 'IN_PROGRESS' },
  });
  await db.task.update({
    where: { id: task.id },
    data: { status: 'ON_REVIEW', submittedAt: new Date() },
  });
  const at = new Date();
  await db.$transaction(async (tx) => {
    await tx.task.update({
      where: { id: task.id },
      data: { status: 'ACCEPTED', acceptedAt: at },
    });
    await tx.taskAcceptance.create({
      data: {
        taskId: task.id,
        employeeId: f.employee.id,
        acceptedById: f.author,
        acceptedAt: at,
        acceptedVolume: '1.005',
        workUnitId: f.unit.id,
        projectPeriodId: f.period.id,
      },
    });
  });
  const event = await db.event.create({
    data: {
      projectId: f.project.id,
      clientId: f.project.clientId,
      type: 'STRATEGY_SESSION',
      title: 'Событие до финансов',
      startsAt: new Date(),
      createdById: f.author,
      updatedById: f.author,
    },
  });
  await db.eventParticipant.create({
    data: { eventId: event.id, employeeId: f.employee.id },
  });
  await db.communicationChannel.create({
    data: {
      projectId: f.project.id,
      provider: 'TELEGRAM',
      url: 'https://t.me/synthetic',
      createdById: f.author,
      updatedById: f.author,
    },
  });
  const invoiceId = randomUUID();
  await db.$executeRaw`INSERT INTO invoices(id,project_id,number,amount,updated_at) VALUES(${invoiceId}::uuid,${f.project.id}::uuid,'SYNTHETIC',100.10,now())`;
  await db.$executeRaw`INSERT INTO payments(id,project_id,invoice_id,amount,paid_at,updated_at) VALUES(gen_random_uuid(),${f.project.id}::uuid,${invoiceId}::uuid,50.05,'2026-12-01',now())`;
  await db.$executeRaw`INSERT INTO payment_schedule_items(id,project_id,amount,due_date,updated_at) VALUES(gen_random_uuid(),${f.project.id}::uuid,100.10,'2026-12-05',now())`;
  const ledgerTables = ['invoices', 'payments', 'payment_schedule_items'];
  const ledgerBefore = await Promise.all(
    ledgerTables.map((table) =>
      db.$queryRawUnsafe<{ value: string }[]>(
        `SELECT to_jsonb(t)::text AS value FROM "${table}" t`,
      ),
    ),
  );
  const before = await rows(db);
  applyMigrations(url);
  expect(await rows(db)).toEqual(before);
  for (const [index, table] of ledgerTables.entries()) {
    expect(
      await db.$queryRawUnsafe<{ value: string }[]>(
        `SELECT (to_jsonb(t)-'currency')::text AS value FROM "${table}" t`,
      ),
    ).toEqual(ledgerBefore[index]);
    const currencies = await db.$queryRawUnsafe<{ currency: string }[]>(
      `SELECT DISTINCT currency FROM "${table}"`,
    );
    expect(currencies).toEqual([{ currency: 'KZT' }]);
  }

  expect(await db.accrual.count()).toBe(0);
}
export async function checkFinanceGuard(url: string, db: PrismaClient) {
  applyMigrations(url, { before: 'tz01_11_finance' });
  const f = await schemaWorkFixture(db);
  const reporting = await db.reportingPeriod.create({
    data: { projectId: f.project.id, year: 2026, month: 12 },
  });
  await db.$executeRaw`INSERT INTO accruals(id,employee_id,project_id,period_id,amount,updated_at) VALUES(gen_random_uuid(),${f.employee.id}::uuid,${f.project.id}::uuid,${reporting.id}::uuid,123.45,now())`;
  const before = await db.$queryRaw<
    { value: string }[]
  >`SELECT row_to_json(a)::text AS value FROM accruals a`;
  expect(() => {
    applyMigrations(url);
  }).toThrow();
  expect(
    await db.$queryRaw<
      { value: string }[]
    >`SELECT row_to_json(a)::text AS value FROM accruals a`,
  ).toEqual(before);
  const [created] = await db.$queryRaw<
    { table: string | null }[]
  >`SELECT to_regclass('financial_parameter_sets')::text AS table`;
  expect(created?.table).toBeNull();
}
