import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { createDeal } from '../support/factories';
import { dataOf, errorOf } from '../support/http';
import { metricDelta, scrapeMetrics } from '../support/metrics';
import { fixedCalculation } from '../support/calculations';
import { salesActor, salesDeal } from '../support/sales';

type Deal = {
  id: string;
  version: number;
  stage: string;
  status: string;
  amount: string;
  directionId: string;
  approvedProposalId: string;
};
const STAGES = [
  'QUALIFICATION',
  'FIRST_CALL',
  'PROJECT_CALCULATION',
  'INDIVIDUAL_PROPOSAL',
  'SECOND_CALL',
  'FINAL_PROPOSAL',
] as const;

describe('Сделки: переходы, ответственность, конкуренция и аудит', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  it('полный путь до 1.8, запрет возврата и отказа с сохранением истории', async () => {
    const { api } = await salesActor(t);
    const metricsBefore = await scrapeMetrics(t);
    const client = dataOf<{ id: string }>(
      await api
        .post('/clients', { name: 'Кофейня', type: 'LEGAL_ENTITY' })
        .expect(201),
    );
    let deal = dataOf<Deal>(
      await api
        .post('/deals', { title: 'Реклама кофейни', clientId: client.id })
        .expect(201),
    );
    // Список и карточка подписывают клиента и ответственного: Kanban не догружает их по одному
    const listed = dataOf<{
      items: { id: string; clientName: string; responsibleName: string }[];
    }>(await api.get(`/deals?clientId=${client.id}`).expect(200));
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]).toMatchObject({
      id: deal.id,
      clientName: 'Кофейня',
    });
    expect(listed.items[0]?.responsibleName).toMatch(/\S/);
    expect(
      dataOf<{ clientName: string }>(
        await api.get(`/deals/${deal.id}`).expect(200),
      ).clientName,
    ).toBe('Кофейня');
    for (const stage of STAGES) {
      if (stage === 'PROJECT_CALCULATION') {
        expect(
          errorOf(
            await api
              .post(`/deals/${deal.id}/stage`, { version: deal.version, stage })
              .expect(422),
          ).code,
        ).toBe('DEAL_DIRECTION_REQUIRED');
        deal = dataOf<Deal>(
          await api
            .patch(`/deals/${deal.id}`, {
              version: deal.version,
              directionId: t.directions.ADWAVE,
            })
            .expect(200),
        );
      }
      // С 1.4 дальше — только с зафиксированной версией расчёта (ТЗ калькулятора)
      // Расчёт, как и КП, блокирует сделку и меняет её версию
      if (stage === 'INDIVIDUAL_PROPOSAL') {
        await fixedCalculation(t, api, deal.id);
        deal = dataOf<Deal>(await api.get(`/deals/${deal.id}`).expect(200));
      }
      // КП вне CRM: отметка на 1.5 заменяет отправку из системы
      if (stage === 'SECOND_CALL') {
        expect(
          errorOf(
            await api
              .post(`/deals/${deal.id}/stage`, { version: deal.version, stage })
              .expect(422),
          ).code,
        ).toBe('SENT_PROPOSAL_REQUIRED');
        await api
          .post(`/deals/${deal.id}/notes`, {
            kind: 'EXTERNAL_DATA',
            text: 'КП отправлено клиенту письмом',
          })
          .expect(201);
      }
      deal = dataOf<Deal>(
        await api
          .post(`/deals/${deal.id}/stage`, { version: deal.version, stage })
          .expect(200),
      );
    }
    const path = `/deals/${deal.id}`;
    expect(
      errorOf(
        await api
          .post(`${path}/stage`, {
            version: deal.version,
            stage: 'CONTRACT_APPROVAL',
          })
          .expect(422),
      ).code,
    ).toBe('FINAL_PROPOSAL_REQUIRED');
    const calculation = await t.prisma.proposal.findFirstOrThrow({
      where: { dealId: deal.id, kind: 'CALCULATION', status: 'APPROVED' },
    });
    const proposal = dataOf<{ id: string }>(
      await api
        .post(`${path}/proposals/from-calculation`, {
          calculationId: calculation.id,
          kind: 'FINAL',
        })
        .expect(201),
    );
    await api
      .post(`/proposals/${proposal.id}/send`, { version: 1 })
      .expect(200);
    await api
      .post(`/proposals/${proposal.id}/confirm`, {
        version: 2,
        confirmedOn: '2026-01-01',
        comment: 'Клиент подтвердил финальный состав и цену',
      })
      .expect(200);
    deal = dataOf<Deal>(await api.get(path).expect(200));
    deal = dataOf<Deal>(
      await api
        .post(`${path}/stage`, {
          version: deal.version,
          stage: 'CONTRACT_APPROVAL',
        })
        .expect(200),
    );
    const reason = await t.prisma.dealLossReason.findFirstOrThrow();
    expect(
      errorOf(
        await api
          .post(`${path}/lose`, {
            version: deal.version,
            reasonId: reason.id,
            comment: 'Отказ',
          })
          .expect(422),
      ).code,
    ).toBe('DEAL_LOSS_NOT_ALLOWED');
    await api
      .post(`${path}/stage`, {
        version: deal.version,
        stage: 'CONTRACT_SIGNED',
      })
      .expect(422);
    await api
      .post(`${path}/return`, { version: deal.version, comment: ' ' })
      .expect(400);
    expect(
      errorOf(
        await api
          .post(`${path}/return`, {
            version: deal.version,
            comment: 'Клиент просит пересчитать объём',
          })
          .expect(422),
      ).code,
    ).toBe('DOCUMENT_RETURN_NOT_APPROVED');
    const metricsAfter = await scrapeMetrics(t);
    expect(
      metricDelta(metricsBefore, metricsAfter, 'deals_created_total'),
    ).toBe(1);
    expect(
      metricDelta(
        metricsBefore,
        metricsAfter,
        `deals_lost_total{reason="${reason.code}"}`,
      ),
    ).toBe(0);
    const history = dataOf<{
      items: { toStage: string; toStatus: string; changedByName: string }[];
    }>(await api.get(`${path}/history`).expect(200));
    expect(history.items).toHaveLength(8);
    expect(history.items[0]).toMatchObject({
      toStatus: 'OPEN',
      toStage: 'CONTRACT_APPROVAL',
    });
    expect(history.items[0]?.changedByName).toMatch(/\S/);
    expect(
      (
        await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })
      ).amount?.toFixed(2),
    ).toBe('1000000.00');
  });

  it('CEO меняет только ответственного; новый РОП должен быть действующим и работать в направлении', async () => {
    const owner = await salesActor(t);
    const ceo = await salesActor(t, [Role.CEO]);
    const otherDirection = await salesActor(
      t,
      [Role.SALES_HEAD],
      [t.directions.QAITADAN],
    );
    const performer = await salesActor(t, [Role.PERFORMER]);
    const { deal } = await salesDeal(t, owner.user.id, t.directions.ADWAVE);
    await ceo.api
      .patch(`/deals/${deal.id}`, { version: 1, title: 'Запрещено' })
      .expect(403);
    await ceo.api
      .post('/deals', { title: 'Запрещено', clientId: deal.clientId })
      .expect(403);
    for (const id of [otherDirection.user.id, performer.user.id]) {
      expect(
        errorOf(
          await ceo.api
            .put(`/deals/${deal.id}/responsible`, {
              version: 1,
              responsibleUserId: id,
            })
            .expect(422),
        ).code,
      ).toBe('DEAL_RESPONSIBLE_INVALID');
    }
    await t.prisma.user.update({
      where: { id: owner.user.id },
      data: { isActive: false },
    });
    await ceo.api
      .put(`/deals/${deal.id}/responsible`, {
        version: 1,
        responsibleUserId: owner.user.id,
      })
      .expect(422);
  });

  it('чужой контакт не привязывается; ошибка откатывает version, историю и аудит', async () => {
    const owner = await salesActor(t);
    const a = await salesDeal(t, owner.user.id);
    const b = await salesDeal(t, owner.user.id);
    const contact = await t.prisma.clientContact.create({
      data: { clientId: b.client.id, fullName: 'Контакт другого клиента' },
    });
    const before = await t.prisma.auditLog.count({
      where: { entityType: 'Deal', entityId: a.deal.id },
    });
    await owner.api
      .patch(`/deals/${a.deal.id}`, { version: 1, contactId: contact.id })
      .expect(422);
    const after = await t.prisma.deal.findUniqueOrThrow({
      where: { id: a.deal.id },
    });
    expect(after.version).toBe(1);
    expect(
      await t.prisma.auditLog.count({
        where: { entityType: 'Deal', entityId: after.id },
      }),
    ).toBe(before);
  });

  it('параллельные правки одной версии: одна сохраняется, вторая получает 409', async () => {
    const { api, user } = await salesActor(t);
    const { deal } = await salesDeal(t, user.id);
    const responses = await Promise.all(
      ['Первая', 'Вторая'].map((title) =>
        api.patch(`/deals/${deal.id}`, { version: 1, title }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const loser = responses.find((r) => r.status === 409);
    if (!loser) throw new Error('No concurrent conflict');
    expect(errorOf(loser).code).toBe('CONCURRENT_MODIFICATION');
    expect(
      await t.prisma.auditLog.count({
        where: { entityType: 'Deal', entityId: deal.id },
      }),
    ).toBe(1);
  });

  it('отказ защищён на всех этапах 1.1–1.7, причина в архиве недоступна', async () => {
    const { api, user } = await salesActor(t);
    const reason = await t.prisma.dealLossReason.findFirstOrThrow();
    for (const stage of ['NEW_LEAD', ...STAGES] as const) {
      const deal = await createDeal(t.prisma, {
        responsibleUserId: user.id,
        stage,
        directionId: t.directions.ADWAVE,
      });
      await api
        .post(`/deals/${deal.id}/lose`, {
          version: 1,
          reasonId: reason.id,
          comment: 'Бюджет не согласован',
        })
        .expect(200);
    }
    await t.prisma.dealLossReason.update({
      where: { id: reason.id },
      data: { isActive: false },
    });
    const { deal } = await salesDeal(t, user.id);
    await api
      .post(`/deals/${deal.id}/lose`, {
        version: 1,
        reasonId: reason.id,
        comment: 'Отказ',
      })
      .expect(422);
    expect(
      (await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } }))
        .version,
    ).toBe(1);
  });
});
