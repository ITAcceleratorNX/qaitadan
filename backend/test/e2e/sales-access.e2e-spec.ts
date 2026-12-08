import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { createClient, createDeal } from '../support/factories';
import { dataOf } from '../support/http';
import { salesActor, salesDeal } from '../support/sales';

type Card = Record<string, unknown> & { id: string; version: number };
type List = { items: Card[]; meta: { total: number } };

describe('Продажи: области, наборы полей и немедленный отзыв (Т1, Т3, Т10)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  it.each(Object.values(Role))(
    '%s: доступ к чужой карточке и реквизитам',
    async (role) => {
      const owner = await salesActor(t);
      const { deal, client } = await salesDeal(
        t,
        owner.user.id,
        t.directions.ADWAVE,
      );
      const { api } = await salesActor(t, [role]);
      const all = role === Role.CEO || role === Role.OPERATIONS_DIRECTOR;
      const finance = role === Role.FINANCIER || role === Role.ACCOUNTANT;
      const scopedRoles: readonly Role[] = [
        Role.SALES_HEAD,
        Role.TEAM_LEAD,
        Role.OPERATIONS_MARKETER,
        Role.PERFORMER,
      ];
      const scoped = scopedRoles.includes(role);
      const response = await api
        .get(`/deals/${deal.id}`)
        .expect(all || finance ? 200 : role === Role.SALES_HEAD ? 404 : 403);
      if (all || finance) {
        const card = dataOf<Card>(response);
        expect(card).toHaveProperty('amount');
        expect('title' in card).toBe(all);
      }
      const result = await api
        .get(`/clients/${client.id}`)
        .expect(all || finance ? 200 : scoped ? 404 : 403);
      if (all || finance) {
        const card = dataOf<Card>(result);
        expect(card).toHaveProperty('requisites');
        expect('notes' in card).toBe(all);
      }
      await api
        .get(`/clients/${client.id}/contacts`)
        .expect(all ? 200 : scoped && role !== Role.PERFORMER ? 404 : 403);
    },
  );

  it('РОП + финансист: полная своя карточка, только сумма чужой; поиск не раскрывает название', async () => {
    const mixed = await salesActor(
      t,
      [Role.SALES_HEAD, Role.FINANCIER],
      [t.directions.ADWAVE],
    );
    const own = await salesDeal(t, mixed.user.id, t.directions.ADWAVE);
    const other = await salesActor(t);
    const foreign = await salesDeal(t, other.user.id, t.directions.QAITADAN);
    await t.prisma.deal.update({
      where: { id: foreign.deal.id },
      data: { title: 'Скрытый уникальный клиент 7Q' },
    });
    expect(
      dataOf<Card>(await mixed.api.get(`/deals/${own.deal.id}`).expect(200)),
    ).toHaveProperty('title');
    const foreignCard = dataOf<Card>(
      await mixed.api.get(`/deals/${foreign.deal.id}`).expect(200),
    );
    expect(Object.keys(foreignCard).sort()).toEqual([
      'amount',
      'currency',
      'id',
      'number',
    ]);
    const filtered = dataOf<List>(
      await mixed.api.get('/deals?q=Скрытый%20уникальный').expect(200),
    );
    expect(filtered.items).toEqual([]);
    expect(filtered.meta.total).toBe(0);
    expect(
      dataOf<List>(
        await mixed.api.get(`/deals?clientId=${foreign.client.id}`).expect(200),
      ).meta.total,
    ).toBe(0);
    await mixed.api.get(`/deals/${foreign.deal.id}/history`).expect(404);
    await mixed.api.get(`/deals/${foreign.deal.id}/proposals`).expect(404);
  });

  it('две сделки клиента не объединяют чужое направление и своего ответственного', async () => {
    const actor = await salesActor(t, [Role.SALES_HEAD], [t.directions.ADWAVE]);
    const other = await salesActor(t);
    const client = await createClient(t.prisma, { createdById: actor.user.id });
    await createDeal(t.prisma, {
      clientId: client.id,
      responsibleUserId: actor.user.id,
      directionId: t.directions.QAITADAN,
    });
    await createDeal(t.prisma, {
      clientId: client.id,
      responsibleUserId: other.user.id,
      directionId: t.directions.ADWAVE,
    });
    await actor.api.get(`/clients/${client.id}`).expect(404);
    const list = dataOf<List>(
      await actor.api
        .get(`/clients?q=${encodeURIComponent(client.name)}`)
        .expect(200),
    );
    expect(list.items).toEqual([]);
  });

  it('руководство фильтрует по ответственному и периоду создания по Алматы', async () => {
    const first = await salesActor(t);
    const second = await salesActor(t);
    const ceo = await salesActor(t, [Role.CEO]);
    const early = await salesDeal(t, first.user.id);
    const late = await salesDeal(t, second.user.id);
    // 23:30 по Алматы 1 марта и 00:30 2 марта — разные бизнес-дни при одном дне UTC
    await t.prisma.deal.update({
      where: { id: early.deal.id },
      data: { createdAt: new Date('2025-03-01T18:30:00Z') },
    });
    await t.prisma.deal.update({
      where: { id: late.deal.id },
      data: { createdAt: new Date('2025-03-01T19:30:00Z') },
    });
    const ids = async (query: string) =>
      dataOf<List>(await ceo.api.get(`/deals?${query}`).expect(200)).items.map(
        (i) => i.id,
      );
    expect(await ids('createdFrom=2025-03-01&createdTo=2025-03-01')).toEqual([
      early.deal.id,
    ]);
    expect(await ids('createdFrom=2025-03-02&createdTo=2025-03-02')).toEqual([
      late.deal.id,
    ]);
    expect(
      await ids(
        `responsibleUserId=${second.user.id}&createdFrom=2025-03-01&createdTo=2025-03-31`,
      ),
    ).toEqual([late.deal.id]);
    await ceo.api.get('/deals?createdFrom=2025-02-30').expect(400);
  });

  it('«Новые заявки» показывает РОП только свои, руководству — все; указание чужого id не открывает клиента', async () => {
    const owner = await salesActor(t);
    const stranger = await salesActor(t);
    const management = await salesActor(t, [Role.CEO]);
    const own = await salesDeal(t, owner.user.id);
    const foreign = await salesDeal(t, stranger.user.id);
    const ownList = dataOf<List>(
      await owner.api.get('/deals?newLeads=true').expect(200),
    );
    expect(ownList.items.map((i) => i.id)).toContain(own.deal.id);
    expect(ownList.items.map((i) => i.id)).not.toContain(foreign.deal.id);
    const all = dataOf<List>(
      await management.api.get('/deals?newLeads=true').expect(200),
    );
    expect(all.items.map((i) => i.id)).toEqual(
      expect.arrayContaining([own.deal.id, foreign.deal.id]),
    );
    await owner.api
      .post('/deals', { title: 'Попытка', clientId: foreign.client.id })
      .expect(404);
    await owner.api
      .post(`/clients/${foreign.client.id}/contacts`, {
        fullName: 'Скрытый контакт',
      })
      .expect(404);
  });

  it('смена ответственного закрывает сделку, КП, клиента и правку со старым токеном', async () => {
    const old = await salesActor(t);
    const next = await salesActor(t);
    const ceo = await salesActor(t, [Role.CEO]);
    const { deal, client } = await salesDeal(
      t,
      old.user.id,
      t.directions.ADWAVE,
    );
    await ceo.api
      .put(`/deals/${deal.id}/responsible`, {
        version: 1,
        responsibleUserId: next.user.id,
      })
      .expect(200);
    await old.api.get(`/deals/${deal.id}`).expect(404);
    await old.api.get(`/clients/${client.id}`).expect(404);
    await old.api
      .patch(`/deals/${deal.id}`, { version: 1, title: 'Чужая правка' })
      .expect(404);
    await old.api.get(`/deals/${deal.id}/proposals`).expect(404);
    await next.api.get(`/deals/${deal.id}`).expect(200);
    const logs = await t.prisma.auditLog.findMany({
      where: { entityType: 'Deal', entityId: deal.id },
    });
    expect(
      JSON.stringify(logs, (_, value: unknown) =>
        typeof value === 'bigint' ? value.toString() : value,
      ),
    ).toContain(next.user.id);
  });

  it('удаление направления роли действует уже со следующего запроса', async () => {
    const owner = await salesActor(t);
    const { deal } = await salesDeal(t, owner.user.id, t.directions.ADWAVE);
    await owner.api.get(`/deals/${deal.id}`).expect(200);
    await t.prisma.userRoleDirection.deleteMany({
      where: { userId: owner.user.id, directionId: t.directions.ADWAVE },
    });
    await owner.api.get(`/deals/${deal.id}`).expect(404);
  });
});
