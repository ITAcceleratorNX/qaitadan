import { type TestApp, createTestApp } from '../support/app';
import { createService } from '../support/factories';
import { dataOf, errorOf } from '../support/http';
import { MANUAL_PROPOSAL, salesActor, salesDeal } from '../support/sales';

type Proposal = {
  id: string;
  version: number;
  versionNo: number;
  status: string;
  totalAmount: string;
  fxRate: string;
  amountKzt: string;
  lockedAt: string;
  items: { name: string; unitPrice: string }[];
};

describe('КП: версии, фиксация, курс и конкуренция', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  async function fixture() {
    const actor = await salesActor(t);
    const { deal } = await salesDeal(t, actor.user.id, t.directions.ADWAVE);
    await t.prisma.deal.update({
      where: { id: deal.id },
      data: { stage: 'PROJECT_CALCULATION' },
    });
    return { ...actor, deal };
  }
  it('снимок цен и курса не меняется после правок справочников; итог в KZT записывается в сделку', async () => {
    const { api, deal } = await fixture();
    const service = await createService(t.prisma, {
      directionId: t.directions.ADWAVE,
    });
    await t.prisma.exchangeRate.create({
      data: {
        currency: 'USD',
        rateDate: new Date('2026-12-01'),
        rateToKzt: '501.123456',
      },
    });
    const fields = {
      kind: 'FINAL',
      currency: 'USD',
      fxRateDate: '2026-12-01',
      discountAmount: '0.01',
      items: [
        {
          source: 'SERVICE',
          serviceId: service.id,
          name: 'Рекламная кампания',
          billingType: 'MONTHLY',
          quantity: '3',
          unitPrice: '10.01',
        },
      ],
    };
    const proposal = dataOf<Proposal>(
      await api.post(`/deals/${deal.id}/proposals`, fields).expect(201),
    );
    expect(proposal.totalAmount).toBe('30.02');
    expect(proposal.amountKzt).toBe('15043.73');
    await t.prisma.service.update({
      where: { id: service.id },
      data: { name: 'Другое название', unitPrice: '999', isActive: false },
    });
    const rate = await t.prisma.exchangeRate.findFirstOrThrow({
      where: { currency: 'USD' },
    });
    await t.prisma.exchangeRate.update({
      where: { id: rate.id },
      data: { rateToKzt: '600' },
    });
    const approved = dataOf<Proposal>(
      await api
        .post(`/proposals/${proposal.id}/approve`, { version: 1 })
        .expect(200),
    );
    expect(approved.fxRate).toBe('501.123456');
    expect(approved.items[0]).toMatchObject({
      name: 'Рекламная кампания',
      unitPrice: '10.01',
    });
    const saved = await t.prisma.deal.findUniqueOrThrow({
      where: { id: deal.id },
    });
    expect(saved.approvedProposalId).toBe(proposal.id);
    expect(saved.amount?.toFixed(2)).toBe('15043.73');
    await api
      .put(`/proposals/${proposal.id}`, { ...fields, version: 2 })
      .expect(422);
    await api
      .patch(`/deals/${deal.id}`, { version: saved.version, amount: '1' })
      .expect(422);
  });
  it('два параллельных создания получают последовательные номера, два согласования — одного актуального победителя', async () => {
    const { api, deal } = await fixture();
    const responses = await Promise.all([
      api.post(`/deals/${deal.id}/proposals`, MANUAL_PROPOSAL),
      api.post(`/deals/${deal.id}/proposals`, MANUAL_PROPOSAL),
    ]);
    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    const proposals = responses.map(dataOf<Proposal>);
    expect(proposals.map((p) => p.versionNo).sort()).toEqual([1, 2]);
    const approved = await Promise.all(
      proposals.map((p) =>
        api.post(`/proposals/${p.id}/approve`, { version: 1 }),
      ),
    );
    expect(approved.map((r) => r.status)).toEqual([200, 200]);
    const records = await t.prisma.proposal.findMany({
      where: { dealId: deal.id },
    });
    expect(records.map((p) => p.status).sort()).toEqual([
      'APPROVED',
      'SUPERSEDED',
    ]);
    const actual = records.find((p) => p.status === 'APPROVED');
    expect(
      (await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } }))
        .approvedProposalId,
    ).toBe(actual?.id);
  });
  it('отправленное КП можно согласовать без смены момента фиксации, отклонённое — только заменить новой версией', async () => {
    const { api, deal } = await fixture();
    const proposal = dataOf<Proposal>(
      await api
        .post(`/deals/${deal.id}/proposals`, MANUAL_PROPOSAL)
        .expect(201),
    );
    const sent = dataOf<Proposal>(
      await api
        .post(`/proposals/${proposal.id}/send`, { version: 1 })
        .expect(200),
    );
    const approved = dataOf<Proposal>(
      await api
        .post(`/proposals/${proposal.id}/approve`, { version: 2 })
        .expect(200),
    );
    expect(approved.lockedAt).toBe(sent.lockedAt);
    const another = dataOf<Proposal>(
      await api
        .post(`/deals/${deal.id}/proposals`, MANUAL_PROPOSAL)
        .expect(201),
    );
    await api.post(`/proposals/${another.id}/send`, { version: 1 }).expect(200);
    await api
      .post(`/proposals/${another.id}/reject`, { version: 2 })
      .expect(200);
    await api
      .post(`/proposals/${another.id}/approve`, { version: 3 })
      .expect(422);
  });
  it('черновик меняется целиком, с версией; архивная прежняя услуга сохраняется', async () => {
    const { api, deal } = await fixture();
    const service = await createService(t.prisma);
    const fields = {
      ...MANUAL_PROPOSAL,
      items: [
        {
          ...MANUAL_PROPOSAL.items[0],
          source: 'SERVICE',
          serviceId: service.id,
        },
      ],
    };
    const created = dataOf<Proposal>(
      await api.post(`/deals/${deal.id}/proposals`, fields).expect(201),
    );
    await t.prisma.service.update({
      where: { id: service.id },
      data: { isActive: false },
    });
    const changed = dataOf<Proposal>(
      await api
        .put(`/proposals/${created.id}`, {
          ...fields,
          version: 1,
          discountAmount: '0.55',
        })
        .expect(200),
    );
    expect(changed.totalAmount).toBe('150000.00');
    await api
      .put(`/proposals/${created.id}`, { ...fields, version: 1 })
      .expect(409);
    await api.post(`/deals/${deal.id}/proposals`, fields).expect(422);
  });
  it('проверяет направление каталога, валютный курс, сумму, объём и null в обязательных полях', async () => {
    const { api, deal } = await fixture();
    const service = await createService(t.prisma, {
      directionId: t.directions.QAITADAN,
    });
    const path = `/deals/${deal.id}/proposals`;
    await api.post(path, { ...MANUAL_PROPOSAL, currency: 'USD' }).expect(422);
    await api
      .post(path, {
        ...MANUAL_PROPOSAL,
        items: [
          {
            ...MANUAL_PROPOSAL.items[0],
            source: 'SERVICE',
            serviceId: service.id,
          },
        ],
      })
      .expect(422);
    await api
      .post(path, {
        ...MANUAL_PROPOSAL,
        items: [
          {
            ...MANUAL_PROPOSAL.items[0],
            quantity: '999999999',
            unitPrice: '999999999999.99',
          },
        ],
      })
      .expect(422);
    await api
      .post(path, {
        ...MANUAL_PROPOSAL,
        items: [{ ...MANUAL_PROPOSAL.items[0], volume: '10' }],
      })
      .expect(422);
    for (const field of ['kind', 'currency', 'items', 'discountAmount'])
      await api.post(path, { ...MANUAL_PROPOSAL, [field]: null }).expect(400);
    expect(
      errorOf(
        await api
          .post(path, { ...MANUAL_PROPOSAL, currency: 'USX' })
          .expect(400),
      ).code,
    ).toBe('VALIDATION_FAILED');
  });
});
