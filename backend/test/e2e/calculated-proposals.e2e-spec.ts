import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { fixedCalculation } from '../support/calculations';
import { dataOf, errorOf } from '../support/http';
import { salesActor, salesDeal, MANUAL_PROPOSAL } from '../support/sales';

type Proposal = {
  id: string;
  version: number;
  status: string;
  totalAmount: string;
  sourceCalculationId: string;
  confirmation: { confirmedOn: string; comment: string } | null;
  items: { name: string; totalPrice: string }[];
};

describe('КП из расчёта и подтверждение клиента', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-09T12:00:00Z')),
    });
  });
  afterAll(async () => {
    await t.close();
  });

  async function fixture(direction: 'QAITADAN' | 'ADWAVE' = 'ADWAVE') {
    const actor = await salesActor(t);
    const { deal } = await salesDeal(t, actor.user.id, t.directions[direction]);
    await t.prisma.deal.update({
      where: { id: deal.id },
      data: { stage: 'PROJECT_CALCULATION' },
    });
    const calculation = await fixedCalculation(t, actor.api, deal.id);
    const path = `/deals/${deal.id}/proposals/from-calculation`;
    return { ...actor, deal, calculation, path };
  }

  it.each(['QAITADAN', 'ADWAVE'] as const)(
    '%s: переносит сумму и состав; клиентский просмотр не раскрывает экономику',
    async (direction) => {
      const { api, deal, calculation, path } = await fixture(direction);
      const proposal = dataOf<Proposal>(
        await api
          .post(path, { calculationId: calculation.id, kind: 'INDIVIDUAL' })
          .expect(201),
      );
      expect(proposal).toMatchObject({
        totalAmount: '1000000.00',
        sourceCalculationId: calculation.id,
        currency: 'KZT',
        // versionNo общий с расчётом, номер КП — свой: расчёт №1, КП №1
        number: 1,
        documentInfo: { reason: 'На основании расчёта №1' },
      });
      expect(proposal.items).toHaveLength(1);
      const preview = dataOf<Record<string, unknown>>(
        await api.get(`/proposals/${proposal.id}/preview`).expect(200),
      );
      expect(preview.number).toBe(1);
      expect(Object.keys(preview).sort()).toEqual(
        [
          'authorName',
          'directionName',
          'title',
          'dealTitle',
          'clientName',
          'directionId',
          'number',
          'currency',
          'totalAmount',
          'projectPrice',
          'validUntil',
          'createdAt',
          'services',
        ].sort(),
      );
      expect(JSON.stringify(preview)).not.toMatch(
        /salary|fotTotal|margin|resources|motivation|adminShare|ratePerProject/,
      );
      await api
        .post(path, {
          calculationId: calculation.id,
          kind: 'FINAL',
          totalAmount: '1',
        })
        .expect(400);
      await api
        .put(`/proposals/${proposal.id}`, { ...MANUAL_PROPOSAL, version: 1 })
        .expect(422);
      const sent = dataOf<Proposal>(
        await api
          .post(`/proposals/${proposal.id}/send`, { version: 1 })
          .expect(200),
      );
      expect(sent.status).toBe('SENT');
      await api
        .put(`/proposals/${proposal.id}`, {
          ...MANUAL_PROPOSAL,
          version: sent.version,
        })
        .expect(422);
      expect(
        (await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } }))
          .approvedProposalId,
      ).toBeNull();
    },
  );

  it('скрывает чужие расчёты и КП; черновик не становится источником', async () => {
    const first = await fixture();
    const other = await fixture();
    await first.api
      .post(first.path, { calculationId: other.calculation.id, kind: 'FINAL' })
      .expect(404);
    const proposal = dataOf<Proposal>(
      await first.api
        .post(first.path, {
          calculationId: first.calculation.id,
          kind: 'FINAL',
        })
        .expect(201),
    );
    await other.api.get(`/proposals/${proposal.id}/preview`).expect(404);
    await other.api
      .post(`/proposals/${proposal.id}/confirm`, {
        version: 1,
        confirmedOn: '2026-12-09',
        comment: 'Да',
      })
      .expect(404);
    const draft = await t.prisma.proposal.create({
      data: {
        dealId: first.deal.id,
        kind: 'CALCULATION',
        versionNo: 100,
        totalAmount: '0',
      },
    });
    expect(
      errorOf(
        await first.api
          .post(first.path, { calculationId: draft.id, kind: 'FINAL' })
          .expect(422),
      ).code,
    ).toBe('CALCULATION_REQUIRED');
  });

  it('не отправляет КП, расчёт которого уже заменён; сохраняет прошлую версию', async () => {
    const { api, deal, path, calculation } = await fixture();
    const proposal = dataOf<Proposal>(
      await api
        .post(path, { calculationId: calculation.id, kind: 'FINAL' })
        .expect(201),
    );
    await fixedCalculation(t, api, deal.id);
    expect(
      errorOf(
        await api
          .post(`/proposals/${proposal.id}/send`, { version: 1 })
          .expect(422),
      ).code,
    ).toBe('PROPOSAL_CALCULATION_REPLACED');
    expect(
      dataOf<Proposal>(await api.get(`/proposals/${proposal.id}`).expect(200))
        .sourceCalculationId,
    ).toBe(calculation.id);
  });

  it('финальная версия требует отправки, этапа 1.7, даты и комментария; конкуренция не дублирует подтверждение', async () => {
    const { api, deal, calculation, path } = await fixture();
    const proposal = dataOf<Proposal>(
      await api
        .post(path, { calculationId: calculation.id, kind: 'FINAL' })
        .expect(201),
    );
    const confirm = {
      version: 1,
      confirmedOn: '2026-12-09',
      comment: 'Объём и цена подтверждены клиентом',
    };
    await api.post(`/proposals/${proposal.id}/confirm`, confirm).expect(422);
    await t.prisma.deal.update({
      where: { id: deal.id },
      data: { stage: 'FINAL_PROPOSAL' },
    });
    await api
      .post(`/proposals/${proposal.id}/approve`, { version: 1 })
      .expect(422);
    const sent = dataOf<Proposal>(
      await api
        .post(`/proposals/${proposal.id}/send`, { version: 1 })
        .expect(200),
    );
    await api
      .post(`/proposals/${proposal.id}/confirm`, {
        ...confirm,
        version: sent.version,
        comment: '  ',
      })
      .expect(400);
    await api
      .post(`/proposals/${proposal.id}/confirm`, {
        ...confirm,
        version: sent.version,
        confirmedOn: '2026-12-10',
      })
      .expect(422);
    const responses = await Promise.all(
      [1, 2].map(() =>
        api.post(`/proposals/${proposal.id}/confirm`, {
          ...confirm,
          version: sent.version,
        }),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    const saved = dataOf<Proposal>(
      await api.get(`/proposals/${proposal.id}`).expect(200),
    );
    expect(saved.confirmation).toMatchObject({
      confirmedOn: confirm.confirmedOn,
      comment: confirm.comment,
    });
    expect(
      await t.prisma.proposalConfirmation.count({
        where: { proposalId: proposal.id },
      }),
    ).toBe(1);
    const current = await t.prisma.deal.findUniqueOrThrow({
      where: { id: deal.id },
    });
    await api
      .post(`/deals/${deal.id}/stage`, {
        version: current.version,
        stage: 'CONTRACT_APPROVAL',
      })
      .expect(200);
    await expect(
      t.prisma.proposalConfirmation.update({
        where: { proposalId: proposal.id },
        data: { comment: 'Изменено' },
      }),
    ).rejects.toThrow();
  });
});
