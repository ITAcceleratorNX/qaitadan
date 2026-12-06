import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import { Role } from '../support/roles';
import { checkLockedContractRecords } from './contract-lock-checks';
import { type TestDatabase, createTestDatabase } from '../support/database';
import {
  createClient,
  createDeal,
  createProposal,
  createUser,
} from '../support/factories';

/** Ограничения действуют и без API, под прямым SQL. */
describe('Договоры: составные FK, CHECK и неизменяемость', () => {
  let database: TestDatabase;
  let db: PrismaClient;
  let directionId: string;
  let approverId: string;
  let sequence = 0;
  beforeAll(async () => {
    database = await createTestDatabase();
    db = new PrismaClient({ datasourceUrl: database.url });
    directionId = (
      await db.direction.findUniqueOrThrow({ where: { code: 'ADWAVE' } })
    ).id;
    approverId = (await createUser(db, { roles: [Role.CEO] })).id;
  });
  afterAll(async () => {
    await db.$disconnect();
    await database.drop();
  });
  async function fixture() {
    const deal = await createDeal(db, {
      directionId,
      stage: 'CONTRACT_APPROVAL',
    });
    const contract = await db.contract.create({
      data: {
        dealId: deal.id,
        clientId: deal.clientId,
        number: `TEST-${(sequence += 1)}`,
      },
    });
    const version = await db.contractVersion.create({
      data: {
        dealId: deal.id,
        contractId: contract.id,
        versionNo: 1,
        amount: '100',
        items: {
          create: {
            lineNo: 1,
            source: 'MANUAL',
            name: 'Снимок',
            billingType: 'MONTHLY',
            quantity: '1',
            unitPrice: '100',
            totalPrice: '100',
          },
        },
      },
      include: { items: true },
    });
    return { deal, contract, version };
  }
  it('текущая версия принадлежит договору, родитель приложения и исходное КП — той же сделке', async () => {
    const a = await fixture();
    const b = await fixture();
    const source = await createProposal(db, { dealId: b.deal.id });
    await expect(
      db.contract.update({
        where: { id: a.contract.id },
        data: { currentVersionId: b.version.id },
      }),
    ).rejects.toThrow();
    await expect(
      db.contract.update({
        where: { id: a.contract.id },
        data: {
          kind: 'APPENDIX',
          parentContractId: b.contract.id,
          appendixNo: 1,
        },
      }),
    ).rejects.toThrow();
    await expect(
      db.contractVersion.update({
        where: { id: a.version.id },
        data: { sourceProposalId: source.id },
      }),
    ).rejects.toThrow();
    await expect(
      db.contractVersion.update({
        where: { id: a.version.id },
        data: { dealId: b.deal.id },
      }),
    ).rejects.toThrow();
    await expect(
      db.contract.update({
        where: { id: a.contract.id },
        data: { clientId: b.deal.clientId },
      }),
    ).rejects.toThrow();
  });
  it.each<Prisma.ContractUncheckedUpdateInput>([
    { kind: 'APPENDIX' },
    { parentContractId: '00000000-0000-4000-8000-000000000000' },
    { appendixNo: 1 },
    { kind: 'APPENDIX', appendixNo: 0 },
    { status: 'SIGNED' },
    { status: 'COMPLETED' },
    { signedOn: new Date('2026-12-01') },
    { signedDocumentUrl: 'https://files.test/scan.pdf' },
  ])('не допускает противоречивую карточку: %j', async (data) => {
    const { contract } = await fixture();
    await expect(
      db.contract.update({ where: { id: contract.id }, data }),
    ).rejects.toThrow();
  });
  it('не дублирует номер договора, номер приложения и номер версии', async () => {
    const a = await fixture();
    const b = await fixture();
    await expect(
      db.contract.update({
        where: { id: b.contract.id },
        data: { number: a.contract.number },
      }),
    ).rejects.toThrow();
    await expect(
      db.contractVersion.create({
        data: {
          contractId: a.contract.id,
          dealId: a.deal.id,
          versionNo: 1,
          amount: '1',
        },
      }),
    ).rejects.toThrow();
    const parent = a.contract;
    const fields = {
      dealId: a.deal.id,
      clientId: a.deal.clientId,
      kind: 'APPENDIX' as const,
      parentContractId: parent.id,
      appendixNo: 1,
    };
    await db.contract.create({
      data: { ...fields, number: `APP-${(sequence += 1)}` },
    });
    await expect(
      db.contract.create({
        data: { ...fields, number: `APP-${(sequence += 1)}` },
      }),
    ).rejects.toThrow();
  });
  it.each<Prisma.ContractVersionUncheckedUpdateInput>([
    { currency: 'usd' },
    { currency: 'USD' },
    { currency: 'USD', fxRate: '0', fxRateDate: new Date('2026-12-01') },
    { currency: 'USD', fxRate: '1' },
    { currency: 'KZT', fxRate: '1' },
    { amount: '-1' },
    { discountAmount: '-1' },
    { startsOn: new Date('2026-12-02'), endsOn: new Date('2026-12-01') },
    { periodLength: 1 },
    { periodUnit: 'MONTH' },
    { periodLength: 0, periodUnit: 'DAY' },
    { status: 'APPROVED', lockedAt: new Date() },
    { status: 'ON_APPROVAL' },
    { versionNo: 0 },
  ])('проверяет валюту, сроки и состояние версии: %j', async (data) => {
    const { version } = await fixture();
    await expect(
      db.contractVersion.update({ where: { id: version.id }, data }),
    ).rejects.toThrow();
  });
  it.each<Prisma.ContractItemUncheckedUpdateInput>([
    { source: 'SERVICE' },
    { quantity: '0' },
    { unitPrice: '-1' },
    { totalPrice: '-1' },
    { volume: '1' },
    { lineNo: 0 },
  ])('проверяет позицию: %j', async (data) => {
    const { version } = await fixture();
    const id = version.items[0]?.id;
    await expect(
      db.contractItem.update({ where: { id }, data }),
    ).rejects.toThrow();
  });
  it('фиксированная версия и позиции не меняются, не удаляются и не переносятся между версиями', async () => {
    const a = await fixture();
    const b = await fixture();
    await checkLockedContractRecords(db, a, b, approverId);
  });
  it('родитель строки той же версии; решение с ролью из справочника ролей, отклонение с причиной', async () => {
    const a = await fixture();
    const b = await fixture();
    await expect(
      db.contractItem.update({
        where: { id: a.version.items[0]?.id },
        data: { parentItemId: b.version.items[0]?.id },
      }),
    ).rejects.toThrow();
    const ceo = await db.role.findUniqueOrThrow({ where: { code: Role.CEO } });
    const fields = {
      contractVersionId: a.version.id,
      approverUserId: approverId,
      approverRoleId: ceo.id,
      approverRoleName: ceo.name,
      decision: 'APPROVED' as const,
      decidedAt: new Date(),
    };
    // Согласовать может любая роль с contract.approve (решение ПМ), но только существующая
    await expect(
      db.contractApproval.create({
        data: { ...fields, approverRoleId: randomUUID() },
      }),
    ).rejects.toThrow('fk_contract_approvals_approver_role_id');
    await expect(
      db.contractApproval.create({
        data: { ...fields, decision: 'REJECTED', comment: ' ' },
      }),
    ).rejects.toThrow('ck_contract_approvals_decision');
    await expect(
      db.contractApproval.create({ data: { ...fields, decidedAt: null } }),
    ).rejects.toThrow();
  });
  it('метаданные файла требуют типизированную связь и неотрицательный размер', async () => {
    await expect(
      db.document.create({ data: { type: 'PDF', fileName: 'Без связи.pdf' } }),
    ).rejects.toThrow('ck_documents_binding');
    const client = await createClient(db);
    await expect(
      db.document.create({
        data: {
          type: 'PDF',
          fileName: 'Размер.pdf',
          clientId: client.id,
          sizeBytes: -1,
        },
      }),
    ).rejects.toThrow('ck_documents_size');
    await expect(
      db.document.create({
        data: { type: 'PDF', fileName: 'Клиент.pdf', clientId: client.id },
      }),
    ).resolves.toMatchObject({ clientId: client.id });
    await expect(
      db.documentCounter.create({
        data: { directionId, year: 2026, lastValue: 0 },
      }),
    ).rejects.toThrow('ck_document_counters_value');
  });
});
