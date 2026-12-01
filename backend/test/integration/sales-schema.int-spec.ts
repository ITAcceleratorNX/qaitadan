import { Prisma, PrismaClient } from '@prisma/client';
import { toApiError } from '../../src/platform/errors/to-api-error';
import { type TestDatabase, createTestDatabase } from '../support/database';
import {
  createClient,
  createDeal,
  createProposal,
  createUser,
} from '../support/factories';

describe('Продажи: последний рубеж в PostgreSQL (§5.4 №3–7, №23, №30)', () => {
  let database: TestDatabase;
  let db: PrismaClient;
  let directionId: string;
  beforeAll(async () => {
    database = await createTestDatabase();
    db = new PrismaClient({ datasourceUrl: database.url });
    directionId = (
      await db.direction.findUniqueOrThrow({ where: { code: 'ADWAVE' } })
    ).id;
  });
  afterAll(async () => {
    await db.$disconnect();
    await database.drop();
  });

  it.each<Prisma.DealUncheckedUpdateInput>([
    { stage: 'PROJECT_CALCULATION' },
    { status: 'LOST' },
    { status: 'LOST', lostComment: ' ' },
    { stage: 'CONTRACT_SIGNED' },
    { status: 'WON' },
    { amount: '-0.01' },
  ])('не сохраняет противоречивое состояние сделки: %j', async (data) => {
    const deal = await createDeal(db);
    await expect(
      db.deal.update({ where: { id: deal.id }, data }),
    ).rejects.toThrow();
  });
  it('запрещает отказ на 1.8 даже со всеми полями, а на 1.7 разрешает', async () => {
    const deal = await createDeal(db, { directionId, stage: 'FINAL_PROPOSAL' });
    const reason = await db.dealLossReason.findFirstOrThrow();
    const fields = {
      status: 'LOST' as const,
      lostReasonId: reason.id,
      lostComment: 'Причина',
      lostAt: new Date(),
    };
    await expect(
      db.deal.update({
        where: { id: deal.id },
        data: { ...fields, stage: 'CONTRACT_APPROVAL' },
      }),
    ).rejects.toThrow('ck_deals_loss_rules');
    await expect(
      db.deal.update({ where: { id: deal.id }, data: fields }),
    ).resolves.toMatchObject({ status: 'LOST', stage: 'FINAL_PROPOSAL' });
  });
  it('согласованное КП и контакт принадлежат той же сделке и клиенту', async () => {
    const deal = await createDeal(db);
    const proposal = await createProposal(db);
    await expect(
      db.deal.update({
        where: { id: deal.id },
        data: { approvedProposalId: proposal.id },
      }),
    ).rejects.toThrow();
    const client = await createClient(db);
    const contact = await db.clientContact.create({
      data: { clientId: client.id, fullName: 'Контакт' },
    });
    await expect(
      db.deal.update({
        where: { id: deal.id },
        data: { contactId: contact.id },
      }),
    ).rejects.toThrow();
  });
  it('не создаёт две одинаковые версии одной сделки', async () => {
    const proposal = await createProposal(db);
    await expect(
      createProposal(db, { dealId: proposal.dealId }),
    ).rejects.toThrow();
  });
  it.each<Prisma.ProposalUncheckedUpdateInput>([
    { currency: 'usd' },
    { currency: 'USD' },
    { currency: 'USD', fxRate: '1' },
    { currency: 'USD', fxRate: '0', fxRateDate: new Date('2026-12-01') },
    { currency: 'KZT', fxRate: '1' },
    { totalAmount: '-1' },
    { discountAmount: '-1' },
    { versionNo: 0 },
    { status: 'SENT' },
    { status: 'APPROVED', lockedAt: new Date() },
  ])('проверяет валюту и согласованность снимка: %j', async (data) => {
    const proposal = await createProposal(db);
    await expect(
      db.proposal.update({ where: { id: proposal.id }, data }),
    ).rejects.toThrow();
  });
  it.each<Prisma.ProposalItemUncheckedUpdateInput>([
    { source: 'SERVICE' },
    { quantity: '0' },
    { quantity: '-1' },
    { unitPrice: '-1' },
    { totalPrice: '-1' },
    { lineNo: 0 },
    { volume: '2' },
  ])('проверяет позицию: %j', async (data) => {
    const proposal = await createProposal(db);
    const item = proposal.items[0];
    if (!item) throw new Error('No fixture item');
    await expect(
      db.proposalItem.update({ where: { id: item.id }, data }),
    ).rejects.toThrow();
  });
  it('зафиксированное КП и его состав неизменяемы при UPDATE, DELETE, INSERT и переносе позиции', async () => {
    const proposal = await createProposal(db);
    const draft = await createProposal(db);
    const approver = await createUser(db);
    await db.proposal.update({
      where: { id: proposal.id },
      data: {
        status: 'APPROVED',
        lockedAt: new Date(),
        approvedAt: new Date(),
        approvedById: approver.id,
      },
    });
    const item = proposal.items[0];
    const otherItem = draft.items[0];
    if (!item || !otherItem) throw new Error('No fixture items');
    const operations = [
      () =>
        db.proposal.update({
          where: { id: proposal.id },
          data: { totalAmount: '200' },
        }),
      () =>
        db.proposal.update({
          where: { id: proposal.id },
          data: { lockedAt: null, status: 'DRAFT' },
        }),
      () => db.proposal.delete({ where: { id: proposal.id } }),
      () =>
        db.proposalItem.update({
          where: { id: item.id },
          data: { name: 'Подмена' },
        }),
      () => db.proposalItem.delete({ where: { id: item.id } }),
      () =>
        db.proposalItem.update({
          where: { id: item.id },
          data: { proposalId: draft.id, lineNo: 2 },
        }),
      () =>
        db.proposalItem.update({
          where: { id: otherItem.id },
          data: { proposalId: proposal.id, lineNo: 2 },
        }),
      () =>
        db.proposalItem.create({
          data: {
            proposalId: proposal.id,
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
    for (const operation of operations) {
      const error = await operation().catch((failure: unknown) => failure);
      expect({
        code: toApiError(error).code,
        message: String(error),
      }).toMatchObject({ code: 'PROPOSAL_LOCKED' });
    }
  });
  it('родитель позиции — из того же КП, первичный контакт один, согласие парное', async () => {
    const a = await createProposal(db);
    const b = await createProposal(db);
    await expect(
      db.proposalItem.update({
        where: { id: a.items[0]?.id },
        data: { parentItemId: b.items[0]?.id },
      }),
    ).rejects.toThrow();
    const client = await createClient(db);
    await db.clientContact.create({
      data: { clientId: client.id, fullName: 'Первый', isPrimary: true },
    });
    await expect(
      db.clientContact.create({
        data: { clientId: client.id, fullName: 'Второй', isPrimary: true },
      }),
    ).rejects.toThrow();
    await expect(
      db.clientContact.create({
        data: {
          clientId: client.id,
          fullName: 'Без основания',
          consentGivenOn: new Date(),
        },
      }),
    ).rejects.toThrow('ck_client_contacts_consent');
  });
});
