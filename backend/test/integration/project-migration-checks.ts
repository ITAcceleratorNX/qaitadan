import type { PrismaClient } from '@prisma/client';
import { createClient, createDeal, createEmployee } from '../support/factories';
import { applyMigrations } from '../support/migrations';
export const LEGACY_PROJECT_TABLES = [
  'projects',
  'project_services',
  'project_packages',
  'project_assignments',
] as const;
export async function checkProjectMigrationGuard(
  url: string,
  db: PrismaClient,
  table: (typeof LEGACY_PROJECT_TABLES)[number],
) {
  applyMigrations(url, { before: 'tz01_09_projects' });
  const client = await createClient(db);
  const [project] = await db.$queryRaw<
    { id: string }[]
  >`INSERT INTO projects(id,client_id,name,updated_at) VALUES(gen_random_uuid(),${client.id}::uuid,'Legacy project',now()) RETURNING id`;
  if (!project) throw new Error('No project');
  if (table === 'project_services')
    await db.$executeRaw`INSERT INTO project_services(id,project_id,name_snapshot,unit_price,total_price,updated_at) VALUES(gen_random_uuid(),${project.id}::uuid,'Legacy',1,1,now())`;
  if (table === 'project_packages')
    await db.$executeRaw`INSERT INTO project_packages(id,project_id,name_snapshot,price,total_price,updated_at) VALUES(gen_random_uuid(),${project.id}::uuid,'Legacy',1,1,now())`;
  if (table === 'project_assignments') {
    const employee = await createEmployee(db);
    await db.$executeRaw`INSERT INTO project_assignments(id,project_id,employee_id,role_label,updated_at) VALUES(gen_random_uuid(),${project.id}::uuid,${employee.id}::uuid,'Legacy',now())`;
  }
  const before = await db.$queryRawUnsafe<{ row: unknown }[]>(
    `SELECT to_jsonb(t) AS row FROM "${table}" t`,
  );
  expect(() => {
    applyMigrations(url);
  }).toThrow(`${table} is not empty`);
  expect(
    await db.$queryRawUnsafe<{ row: unknown }[]>(
      `SELECT to_jsonb(t) AS row FROM "${table}" t`,
    ),
  ).toEqual(before);
  const [created] = await db.$queryRaw<
    { exists: boolean }[]
  >`SELECT to_regclass('project_periods') IS NOT NULL AS exists`;
  expect(created?.exists).toBe(false);
}
export async function checkDocumentsPreservedByProjects(
  url: string,
  db: PrismaClient,
) {
  applyMigrations(url, { before: 'tz01_09_projects' });
  const deal = await createDeal(db);
  const contract = await db.contract.create({
    data: { dealId: deal.id, clientId: deal.clientId, number: 'PRESERVED-PR5' },
  });
  const version = await db.contractVersion.create({
    data: {
      contractId: contract.id,
      dealId: deal.id,
      versionNo: 1,
      amount: '123.45',
      items: {
        create: {
          lineNo: 1,
          source: 'MANUAL',
          name: 'Снимок',
          billingType: 'MONTHLY',
          quantity: '1',
          unitPrice: '123.45',
          totalPrice: '123.45',
        },
      },
    },
    include: { items: true },
  });
  applyMigrations(url);
  expect(await db.deal.findUniqueOrThrow({ where: { id: deal.id } })).toEqual(
    deal,
  );
  expect(
    await db.contract.findUniqueOrThrow({ where: { id: contract.id } }),
  ).toEqual(contract);
  expect(
    await db.contractVersion.findUniqueOrThrow({
      where: { id: version.id },
      include: { items: true },
    }),
  ).toEqual(version);
}
