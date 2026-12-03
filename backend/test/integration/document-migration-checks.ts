import type { PrismaClient } from '@prisma/client';
import { createDeal, createProposal } from '../support/factories';
import { applyMigrations } from '../support/migrations';

/** Контракты/полиморфные файлы без переноса: предохранитель срабатывает до первого DDL. */
export async function checkDocumentMigrationGuard(
  url: string,
  db: PrismaClient,
  table: 'contracts' | 'documents',
) {
  applyMigrations(url, { before: 'tz01_08_documents' });
  if (table === 'contracts') {
    const deal = await createDeal(db);
    await db.$executeRaw`INSERT INTO contracts (id,client_id,number,status,updated_at)
      VALUES (gen_random_uuid(),${deal.clientId}::uuid,'LEGACY-1','ACTIVE',now())`;
  } else {
    await db.$executeRaw`INSERT INTO documents (id,entity_type,entity_id,type,file_name)
      VALUES (gen_random_uuid(),'OTHER',gen_random_uuid(),'PDF','legacy.pdf')`;
  }
  const before = await db.$queryRawUnsafe<{ row: unknown }[]>(
    `SELECT to_jsonb(t) AS row FROM "${table}" t`,
  );
  expect(() => {
    applyMigrations(url);
  }).toThrow(`${table} is not empty`);
  const after = await db.$queryRawUnsafe<{ row: unknown }[]>(
    `SELECT to_jsonb(t) AS row FROM "${table}" t`,
  );
  expect(after).toEqual(before);
  const [created] = await db.$queryRaw<
    { exists: boolean }[]
  >`SELECT to_regclass('public.contract_versions') IS NOT NULL AS exists`;
  expect(created?.exists).toBe(false);
}
export async function checkSalesPreservedByDocuments(
  url: string,
  db: PrismaClient,
) {
  applyMigrations(url, { before: 'tz01_08_documents' });
  const deal = await createDeal(db);
  const proposal = await createProposal(db, { dealId: deal.id });
  const client = await db.client.findUniqueOrThrow({
    where: { id: deal.clientId },
  });
  applyMigrations(url);
  expect(await db.deal.findUniqueOrThrow({ where: { id: deal.id } })).toEqual(
    deal,
  );
  expect(
    await db.proposal.findUniqueOrThrow({
      where: { id: proposal.id },
      include: { items: true },
    }),
  ).toEqual(proposal);
  expect(
    await db.client.findUniqueOrThrow({ where: { id: client.id } }),
  ).toEqual(client);
}
