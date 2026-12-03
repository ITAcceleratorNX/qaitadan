import { PrismaClient } from '@prisma/client';
import { createSnapshotProject } from '../support/factories';
import { applyMigrations } from '../support/migrations';
const TABLES = [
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
] as const;
async function snapshot(db: PrismaClient) {
  const result = new Map<string, readonly string[]>();
  for (const table of TABLES) {
    const rows = await db.$queryRawUnsafe<{ value: string }[]>(
      `SELECT row_to_json(t)::text AS value FROM "${table}" t ORDER BY row_to_json(t)::text`,
    );
    result.set(
      table,
      rows.map((r) => r.value),
    );
  }
  return result;
}
export async function checkProjectsPreservedByWork(
  url: string,
  db: PrismaClient,
) {
  applyMigrations(url, { before: 'tz01_10_work' });
  await createSnapshotProject(db);
  const before = await snapshot(db);
  applyMigrations(url);
  expect(await snapshot(db)).toEqual(before);
  expect(await db.task.count()).toBe(0);
  expect(await db.event.count()).toBe(0);
  expect(await db.communicationChannel.count()).toBe(0);
}
