import { uploadDraftFiles } from '../support/document-files';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import {
  type ContractView,
  type VersionView,
  CONTRACT_FIELDS,
  approveVersion,
  draftContract,
  signApproved,
} from '../support/contracts';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';

describe('Договор: адаптация, согласование, подписание и версии', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  beforeAll(async () => {
    t = await createTestApp();
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });

  it('фиксирует условия независимо от КП, согласует, подписывает и переводит сделку в WON с историей', async () => {
    const fixture = await draftContract(t, ops);
    const replaced = dataOf<VersionView>(
      await ops
        .put(`/contract-versions/${fixture.version.id}`, {
          ...CONTRACT_FIELDS,
          version: 1,
        })
        .expect(200),
    );
    expect(replaced.amount).toBe('150000.50');
    expect(replaced.periodLength).toBe(1);
    const quote = await t.prisma.proposal.findUniqueOrThrow({
      where: { id: fixture.proposal.id },
    });
    expect(quote.totalAmount.toFixed(2)).toBe('100.00');
    const before = dataOf<ContractView>(
      await accountant.get(`/contracts/${fixture.contract.id}`).expect(200),
    );
    expect(
      errorOf(
        await accountant
          .post(`/contracts/${fixture.contract.id}/sign`, {
            version: before.version,
            signedOn: '2026-12-01',
            signedDocumentId: '00000000-0000-4000-8000-000000000001',
          })
          .expect(422),
      ).code,
    ).toBe('CONTRACT_APPROVAL_REQUIRED');
    await approveVersion(ops, replaced);
    await ops
      .put(`/contract-versions/${fixture.version.id}`, {
        ...CONTRACT_FIELDS,
        version: 4,
      })
      .expect(422);
    const signed = await signApproved(accountant, fixture.contract.id);
    expect(signed).toMatchObject({
      status: 'SIGNED',
      signedOn: '2026-12-01',
    });
    expect(signed.signedDocumentUrl).toMatch(/^\/api\/v1\/private-files\//);
    expect(signed.signedById).toBeTruthy();
    const deal = await t.prisma.deal.findUniqueOrThrow({
      where: { id: fixture.deal.id },
    });
    expect(deal.status).toBe('WON');
    expect(deal.stage).toBe('CONTRACT_SIGNED');
    expect(deal.amount?.toFixed(2)).toBe('150000.50');
    const history = await t.prisma.dealStageHistory.findMany({
      where: { dealId: deal.id },
    });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      fromStage: 'CONTRACT_APPROVAL',
      toStage: 'CONTRACT_SIGNED',
      toStatus: 'WON',
    });
    await ops
      .patch(`/contracts/${signed.id}`, {
        version: signed.version,
        title: 'Подмена',
      })
      .expect(422);
    await accountant
      .put(`/contracts/${signed.id}/number`, {
        version: signed.version,
        number: 'Подмена',
      })
      .expect(422);
    await ops
      .post(`/contracts/${signed.id}/versions`, { version: signed.version })
      .expect(422);
    await accountant
      .post(`/contracts/${signed.id}/sign`, {
        version: signed.version,
        signedOn: '2026-12-02',
        signedDocumentId: '00000000-0000-4000-8000-000000000001',
      })
      .expect(422);
    expect(
      await t.prisma.dealStageHistory.count({ where: { dealId: deal.id } }),
    ).toBe(1);
    expect(
      await t.prisma.auditLog.count({
        where: { entityType: 'Contract', entityId: signed.id },
      }),
    ).toBeGreaterThan(1);
  });
  it('отклонение требует причины; новая версия сохраняет старую и блокирует подписание прежних условий', async () => {
    const { contract, version } = await draftContract(t, ops);
    let sent = dataOf<VersionView>(
      await ops
        .post(`/contract-versions/${version.id}/submit`, { version: 1 })
        .expect(200),
    );
    await ops
      .post(`/contract-versions/${version.id}/approvals`, {
        version: sent.version,
        decision: 'REJECTED',
        comment: ' ',
      })
      .expect(422);
    sent = dataOf<VersionView>(
      await ops
        .post(`/contract-versions/${version.id}/approvals`, {
          version: sent.version,
          decision: 'REJECTED',
          comment: 'Исправить сроки',
        })
        .expect(200),
    );
    let head = dataOf<ContractView>(
      await ops.get(`/contracts/${contract.id}`).expect(200),
    );
    const next = dataOf<VersionView>(
      await ops
        .post(`/contracts/${head.id}/versions`, { version: head.version })
        .expect(201),
    );
    expect(next.versionNo).toBe(2);
    expect(next.status).toBe('DRAFT');
    await approveVersion(ops, next);
    head = dataOf<ContractView>(
      await ops.get(`/contracts/${contract.id}`).expect(200),
    );
    const third = dataOf<VersionView>(
      await ops
        .post(`/contracts/${head.id}/versions`, { version: head.version })
        .expect(201),
    );
    await uploadDraftFiles(ops, third.id);
    await ops
      .post(`/contract-versions/${third.id}/submit`, { version: 1 })
      .expect(200);
    head = dataOf<ContractView>(
      await ops.get(`/contracts/${contract.id}`).expect(200),
    );
    await accountant
      .post(`/contracts/${head.id}/sign`, {
        version: head.version,
        signedOn: '2026-12-01',
        signedDocumentId: '00000000-0000-4000-8000-000000000001',
      })
      .expect(422);
    const approvedThird = dataOf<VersionView>(
      await ops
        .post(`/contract-versions/${third.id}/approvals`, {
          version: 2,
          decision: 'APPROVED',
          bothPartiesAgreed: true,
        })
        .expect(200),
    );
    expect(approvedThird.status).toBe('APPROVED');
    expect(
      (
        await t.prisma.contractVersion.findUniqueOrThrow({
          where: { id: next.id },
        })
      ).status,
    ).toBe('SUPERSEDED');
    expect(
      (
        await t.prisma.contractVersion.findUniqueOrThrow({
          where: { id: sent.id },
        })
      ).status,
    ).toBe('REJECTED');
    const approvals = dataOf<{
      items: { decision: string; comment: string }[];
    }>(await ops.get(`/contract-versions/${sent.id}/approvals`).expect(200));
    expect(approvals.items[0]).toMatchObject({
      decision: 'REJECTED',
      comment: 'Исправить сроки',
    });
    await signApproved(accountant, contract.id);
  });
  it('копирует курс КП, корректировка справочника не пересчитывает договор и подписанную сумму', async () => {
    const { contract, version, deal } = await draftContract(t, ops, {
      currency: 'USD',
    });
    expect(version.fxRate).toBe('500.25');
    expect(version.amountKzt).toBe('50025.00');
    await t.prisma.exchangeRate.create({
      data: {
        currency: 'USD',
        rateDate: new Date('2026-12-01'),
        rateToKzt: '600',
      },
    });
    const edited = dataOf<VersionView>(
      await ops
        .put(`/contract-versions/${version.id}`, {
          version: 1,
          currency: 'USD',
          fxRateDate: '2026-12-01',
          items: [
            { ...CONTRACT_FIELDS.items[0], quantity: '1', unitPrice: '101.01' },
          ],
        })
        .expect(200),
    );
    expect(edited.fxRate).toBe('500.25');
    expect(edited.amountKzt).toBe('50530.25');
    await approveVersion(ops, edited);
    await signApproved(accountant, contract.id);
    expect(
      (
        await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })
      ).amount?.toFixed(2),
    ).toBe('50530.25');
  });
  it('откатывает version, состав и аудит при неверных полях, требует версию и HTTPS-ссылку скана', async () => {
    const { contract, version } = await draftContract(t, ops);
    const path = `/contract-versions/${version.id}`;
    for (const body of [
      { ...CONTRACT_FIELDS, periodLength: null },
      { ...CONTRACT_FIELDS, endsOn: '2026-11-01' },
      {
        ...CONTRACT_FIELDS,
        items: [{ ...CONTRACT_FIELDS.items[0], volume: '3' }],
      },
      { ...CONTRACT_FIELDS, discountAmount: '999999999999.99' },
    ])
      await ops.put(path, { ...body, version: 1 }).expect(422);
    for (const field of ['currency', 'items', 'discountAmount'])
      await ops
        .put(path, { ...CONTRACT_FIELDS, version: 1, [field]: null })
        .expect(400);
    expect(
      (
        await t.prisma.contractVersion.findUniqueOrThrow({
          where: { id: version.id },
        })
      ).version,
    ).toBe(1);
    expect(
      await t.prisma.contractItem.count({
        where: { contractVersionId: version.id },
      }),
    ).toBe(1);
    await ops.put(path, CONTRACT_FIELDS).expect(400);
    await ops
      .patch(`/contracts/${contract.id}`, {
        version: contract.version,
        title: null,
      })
      .expect(200);
    await ops
      .patch(`/contracts/${contract.id}`, {
        version: 2,
        title: 'X'.repeat(201),
      })
      .expect(400);
    await accountant
      .post(`/contracts/${contract.id}/sign`, {
        version: 2,
        signedOn: '2026-12-01',
        signedDocumentUrl: 'javascript:alert(1)',
      })
      .expect(400);
    const foreign = await draftContract(t, ops);
    await ops
      .post('/contracts', {
        dealId: contract.dealId,
        sourceProposalId: foreign.proposal.id,
      })
      .expect(422);
  });
});
