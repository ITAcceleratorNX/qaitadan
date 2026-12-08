import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';

type Deal = { id: string; version: number; stage: string; clientId: string };
type Page<T> = { items: T[] };

describe('Продажи: журнал сделки, история, дубли и клиент вместе со сделкой', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  it('клиент и сделка создаются вместе; ошибка в сделке не оставляет клиента', async () => {
    const { api } = await salesActor(t);
    const deal = dataOf<Deal>(
      await api
        .post('/deals/with-client', {
          client: { name: 'Пекарня у дома', type: 'SOLE_PROPRIETOR' },
          deal: { title: 'Таргет для пекарни', amount: '120000.50' },
        })
        .expect(201),
    );
    const client = dataOf<{ name: string }>(
      await api.get(`/clients/${deal.clientId}`).expect(200),
    );
    expect(client.name).toBe('Пекарня у дома');

    await api
      .post('/deals/with-client', {
        client: { name: 'Клиент без сделки', type: 'INDIVIDUAL' },
        deal: {
          title: 'С ошибкой',
          directionId: '00000000-0000-4000-8000-000000000000',
        },
      })
      .expect(422);
    expect(
      await t.prisma.client.count({ where: { name: 'Клиент без сделки' } }),
    ).toBe(0);

    const ops = await salesActor(t, [Role.OPERATIONS_DIRECTOR]);
    await ops.api
      .post('/deals/with-client', {
        client: { name: 'Без права', type: 'INDIVIDUAL' },
        deal: { title: 'Нельзя' },
      })
      .expect(403);
  });

  it('журнал: потребности и внешние данные по этапам, чужой РОП не видит, руководство читает', async () => {
    const owner = await salesActor(t);
    let deal = dataOf<Deal>(
      await owner.api
        .post('/deals/with-client', {
          client: { name: 'Журнал клиента', type: 'LEGAL_ENTITY' },
          deal: { title: 'Сайт' },
        })
        .expect(201),
    );
    const path = `/deals/${deal.id}/notes`;
    await owner.api
      .post(path, { kind: 'NEED', text: 'Нужен сайт к весне' })
      .expect(201);
    expect(
      errorOf(
        await owner.api
          .post(path, { kind: 'EXTERNAL_DATA', text: 'Смета подрядчика' })
          .expect(422),
      ).code,
    ).toBe('DEAL_NOTE_EXTERNAL_STAGE');
    await owner.api.post(path, { kind: 'COMMENT', text: '   ' }).expect(400);

    for (const stage of ['QUALIFICATION', 'FIRST_CALL']) {
      deal = dataOf<Deal>(
        await owner.api
          .post(`/deals/${deal.id}/stage`, { version: deal.version, stage })
          .expect(200),
      );
    }
    deal = dataOf<Deal>(
      await owner.api
        .patch(`/deals/${deal.id}`, {
          version: deal.version,
          directionId: t.directions.ADWAVE,
          amount: '500000.00',
        })
        .expect(200),
    );
    deal = dataOf<Deal>(
      await owner.api
        .post(`/deals/${deal.id}/stage`, {
          version: deal.version,
          stage: 'PROJECT_CALCULATION',
        })
        .expect(200),
    );
    const external = dataOf<{ stage: string; createdByName: string }>(
      await owner.api
        .post(path, { kind: 'EXTERNAL_DATA', text: 'Смета подрядчика' })
        .expect(201),
    );
    expect(external.stage).toBe('PROJECT_CALCULATION');
    expect(external.createdByName).toMatch(/\S/);

    const notes = dataOf<Page<{ kind: string; text: string }>>(
      await owner.api.get(path).expect(200),
    );
    expect(notes.items.map((note) => note.kind)).toEqual([
      'EXTERNAL_DATA',
      'NEED',
    ]);
    // Текст может содержать личные данные: в журнале аудита его нет
    const audit = await t.prisma.auditLog.findMany({
      where: { entityType: 'DealNote' },
      select: { changes: true },
    });
    expect(JSON.stringify(audit)).not.toContain('Смета подрядчика');

    const stranger = await salesActor(t);
    await stranger.api.get(path).expect(404);
    await stranger.api.post(path, { kind: 'NEED', text: 'x' }).expect(404);
    const ops = await salesActor(t, [Role.OPERATIONS_DIRECTOR]);
    await ops.api.get(path).expect(200);
    await ops.api.post(path, { kind: 'NEED', text: 'x' }).expect(403);

    const changes = dataOf<
      Page<{
        actorName: string;
        changes: { field: string; from: string | null; to: string | null }[];
      }>
    >(await ops.api.get(`/deals/${deal.id}/changes`).expect(200));
    const fields = changes.items.flatMap((item) =>
      item.changes.map((change) => change.field),
    );
    expect(fields).toEqual(
      expect.arrayContaining(['stage', 'amount', 'directionId', 'title']),
    );
    expect(fields).not.toContain('version');
    expect(changes.items[0]?.actorName).toMatch(/\S/);
    await stranger.api.get(`/deals/${deal.id}/changes`).expect(404);

    const reason = await t.prisma.dealLossReason.findFirstOrThrow();
    deal = dataOf<Deal>(await owner.api.get(`/deals/${deal.id}`).expect(200));
    await owner.api
      .post(`/deals/${deal.id}/lose`, {
        version: deal.version,
        reasonId: reason.id,
        comment: 'Выбрали другое агентство',
      })
      .expect(200);
    expect(
      errorOf(
        await owner.api
          .post(path, { kind: 'COMMENT', text: 'Поздно' })
          .expect(422),
      ).code,
    ).toBe('DEAL_CLOSED');
  });

  it('дубли: свой клиент — предупреждение с причинами, чужой — нейтральный конфликт', async () => {
    const owner = await salesActor(t);
    const deal = dataOf<Deal>(
      await owner.api
        .post('/deals/with-client', {
          client: { name: 'ТОО «Альфа Медиа»', type: 'LEGAL_ENTITY' },
          deal: { title: 'Ведение соцсетей' },
        })
        .expect(201),
    );
    await owner.api
      .post(`/clients/${deal.clientId}/contacts`, {
        fullName: 'Алия Сериккызы',
        phone: '+7 (701) 111-22-33',
        email: 'Aliya@Alfa.kz',
        isPrimary: true,
      })
      .expect(201);

    const own = dataOf<{
      visible: { id: string; reasons: string[] }[];
      hidden: boolean;
    }>(
      await owner.api
        .post('/clients/duplicates', {
          name: 'альфа-медиа',
          phone: '87011112233',
          email: 'aliya@alfa.kz ',
        })
        .expect(200),
    );
    expect(own).toEqual({
      visible: [
        {
          id: deal.clientId,
          name: 'ТОО «Альфа Медиа»',
          isActive: true,
          reasons: ['NAME', 'PHONE', 'EMAIL'],
        },
      ],
      hidden: false,
    });
    expect(
      dataOf<{ visible: unknown[] }>(
        await owner.api
          .post('/clients/duplicates', {
            name: 'Альфа Медиа',
            exceptId: deal.clientId,
          })
          .expect(200),
      ).visible,
    ).toEqual([]);

    const stranger = await salesActor(t);
    expect(
      dataOf<object>(
        await stranger.api
          .post('/clients/duplicates', { phone: '+77011112233' })
          .expect(200),
      ),
    ).toEqual({ visible: [], hidden: true });
    const conflict = errorOf(
      await stranger.api
        .post('/clients', { name: 'АЛЬФА МЕДИА', type: 'LEGAL_ENTITY' })
        .expect(409),
    );
    expect(conflict.code).toBe('CLIENT_DUPLICATE_HIDDEN');
    expect(JSON.stringify(conflict)).not.toContain(deal.clientId);
    await stranger.api
      .post('/deals/with-client', {
        client: { name: 'Альфа-Медиа', type: 'LEGAL_ENTITY' },
        deal: { title: 'Дубль' },
      })
      .expect(409);

    // Список клиентов: видимые сделки и основной контакт
    const listed = dataOf<
      Page<{
        id: string;
        deals: number;
        openDeals: number;
        primaryContact: { fullName: string } | null;
      }>
    >(await owner.api.get('/clients?q=Альфа').expect(200));
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]).toMatchObject({
      id: deal.clientId,
      deals: 1,
      openDeals: 1,
      primaryContact: { fullName: 'Алия Сериккызы' },
    });
  });
});
