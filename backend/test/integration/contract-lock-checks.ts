import { PrismaClient } from '@prisma/client';
import { toApiError } from '../../src/platform/errors/to-api-error';

interface ContractFixture {
  contract: { id: string };
  version: { id: string; items: { id: string }[] };
}

/** Прямые записи в БД не обходят блокировку зафиксированного документа. */
export async function checkLockedContractRecords(
  db: PrismaClient,
  a: ContractFixture,
  b: ContractFixture,
  approverId: string,
) {
  await db.contractVersion.update({
    where: { id: a.version.id },
    data: { status: 'ON_APPROVAL', lockedAt: new Date() },
  });
  const operations = [
    () =>
      db.contractVersion.update({
        where: { id: a.version.id },
        data: { amount: '200' },
      }),
    () =>
      db.contractVersion.update({
        where: { id: a.version.id },
        data: { status: 'DRAFT', lockedAt: null },
      }),
    () => db.contractVersion.delete({ where: { id: a.version.id } }),
    () =>
      db.contractItem.update({
        where: { id: a.version.items[0]?.id },
        data: { unitPrice: '1' },
      }),
    () =>
      db.contractItem.deleteMany({
        where: { contractVersionId: a.version.id },
      }),
    () =>
      db.contractItem.update({
        where: { id: a.version.items[0]?.id },
        data: { contractVersionId: b.version.id, lineNo: 2 },
      }),
    () =>
      db.contractItem.update({
        where: { id: b.version.items[0]?.id },
        data: { contractVersionId: a.version.id, lineNo: 2 },
      }),
    () =>
      db.contractItem.create({
        data: {
          contractVersionId: a.version.id,
          lineNo: 2,
          source: 'MANUAL',
          name: 'Подмена',
          billingType: 'MONTHLY',
          quantity: '1',
          unitPrice: '1',
          totalPrice: '1',
        },
      }),
  ];
  for (const operation of operations)
    expect(
      toApiError(await operation().catch((error: unknown) => error)).code,
    ).toBe('CONTRACT_VERSION_LOCKED');
  await db.contractVersion.update({
    where: { id: a.version.id },
    data: { status: 'APPROVED', approvedAt: new Date() },
  });
  await db.contract.update({
    where: { id: a.contract.id },
    data: {
      status: 'SIGNED',
      currentVersionId: a.version.id,
      signedOn: new Date('2026-12-01'),
      signedById: approverId,
      signedDocumentUrl: 'https://files.test/scan.pdf',
    },
  });
  for (const data of [
    { number: 'Подмена' },
    { currentVersionId: null },
    { signedDocumentUrl: 'https://files.test/other.pdf' },
  ]) {
    expect(
      toApiError(
        await db.contract
          .update({ where: { id: a.contract.id }, data })
          .catch((error: unknown) => error),
      ).code,
    ).toBe('CONTRACT_SIGNED');
  }
  expect(
    toApiError(
      await db.contract
        .delete({ where: { id: a.contract.id } })
        .catch((error: unknown) => error),
    ).code,
  ).toBe('CONTRACT_SIGNED');
}
