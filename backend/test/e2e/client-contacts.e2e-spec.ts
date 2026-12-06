import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { createDeal } from '../support/factories';
import { dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';

type Client = { id: string; version: number; requisites: unknown };
type Contact = {
  id: string;
  version: number;
  fullName: string;
  phone: string | null;
  email: string | null;
  anonymizedAt: string | null;
  consentDocumentRef: string | null;
};

describe('Клиенты и контакты: валидация, архив, согласие, обезличивание', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  it('проверяет контрольную сумму и уникальный БИН юридического лица, редактирует реквизиты под version', async () => {
    const { api } = await salesActor(t);
    // Синтетический БИН с корректным контрольным разрядом.
    const fields = {
      name: 'Тестовое агентство',
      type: 'LEGAL_ENTITY',
      binIin: '123456789013',
      requisites: { bankName: 'Банк', iban: 'KZ000000000000000000' },
    };
    const client = dataOf<Client>(
      await api.post('/clients', fields).expect(201),
    );
    expect(errorOf(await api.post('/clients', fields).expect(409)).code).toBe(
      'CLIENT_IDENTIFIER_EXISTS',
    );
    expect(
      errorOf(
        await api
          .post('/clients', { ...fields, binIin: '123456789012' })
          .expect(422),
      ).code,
    ).toBe('CLIENT_IDENTIFIER_INVALID');
    const next = dataOf<Client>(
      await api
        .patch(`/clients/${client.id}`, { version: 1, requisites: null })
        .expect(200),
    );
    expect(next.requisites).toBeNull();
    await api
      .patch(`/clients/${client.id}`, { version: 1, name: 'Старая версия' })
      .expect(409);
    for (const field of ['name', 'type', 'isActive'])
      await api
        .patch(`/clients/${client.id}`, {
          version: next.version,
          [field]: null,
        })
        .expect(400);
    await api
      .post('/clients', {
        ...fields,
        binIin: null,
        requisites: { arbitrary: 'нет' },
      })
      .expect(400);
  });
  it('сохраняет согласие, запрещает два основных контакта, архивный контакт нельзя выбрать заново', async () => {
    const { api, user } = await salesActor(t);
    const client = dataOf<Client>(
      await api
        .post('/clients', { name: 'Контакты', type: 'LEGAL_ENTITY' })
        .expect(201),
    );
    const contact = dataOf<Contact>(
      await api
        .post(`/clients/${client.id}/contacts`, {
          fullName: 'Ответственный клиента',
          isPrimary: true,
          consent: {
            givenOn: '2026-12-01',
            basis: 'CONTRACT',
            documentRef: 'Договор 4',
          },
        })
        .expect(201),
    );
    expect(
      errorOf(
        await api
          .post(`/clients/${client.id}/contacts`, {
            fullName: 'Другой',
            isPrimary: true,
          })
          .expect(409),
      ).code,
    ).toBe('CONTACT_PRIMARY_EXISTS');
    const deal = await createDeal(t.prisma, {
      clientId: client.id,
      contactId: contact.id,
      responsibleUserId: user.id,
    });
    await api
      .patch(`/client-contacts/${contact.id}`, {
        version: contact.version,
        isActive: false,
      })
      .expect(200);
    await api
      .patch(`/deals/${deal.id}`, {
        version: 1,
        title: 'Прежняя ссылка остаётся',
        contactId: contact.id,
      })
      .expect(200);
    await api
      .post('/deals', {
        title: 'Новая',
        clientId: client.id,
        contactId: contact.id,
      })
      .expect(422);
    await api
      .post(`/clients/${client.id}/contacts`, {
        fullName: 'Другой',
        isPrimary: true,
      })
      .expect(201);
    await api
      .patch(`/client-contacts/${contact.id}`, {
        version: 2,
        phone: null,
        email: null,
        consent: null,
      })
      .expect(200);
  });
  it('обезличивает архивный контакт и его аудит, сохраняя сделки, суммы и историю этапов', async () => {
    const owner = await salesActor(t);
    const ceo = await salesActor(t, [Role.CEO]);
    const client = dataOf<Client>(
      await owner.api
        .post('/clients', {
          name: 'Клиент без личных данных',
          type: 'LEGAL_ENTITY',
        })
        .expect(201),
    );
    const contact = dataOf<Contact>(
      await owner.api
        .post(`/clients/${client.id}/contacts`, {
          fullName: 'Личные данные контакта',
          position: 'Директор',
          phone: '+7 700 123 45 67',
          email: 'private@agency.test',
          consent: {
            givenOn: '2026-12-01',
            basis: 'WRITTEN',
            documentRef: 'Личная ссылка',
          },
        })
        .expect(201),
    );
    const deal = dataOf<{ id: string; version: number }>(
      await owner.api
        .post('/deals', {
          title: 'Сделка',
          clientId: client.id,
          contactId: contact.id,
          amount: '150000.50',
        })
        .expect(201),
    );
    await owner.api
      .post(`/deals/${deal.id}/stage`, {
        version: deal.version,
        stage: 'QUALIFICATION',
      })
      .expect(200);
    const beforeDeal = await t.prisma.deal.findUniqueOrThrow({
      where: { id: deal.id },
    });
    const history = await t.prisma.dealStageHistory.findMany({
      where: { dealId: deal.id },
    });
    await owner.api
      .post(`/client-contacts/${contact.id}/anonymize`, {
        reason: 'Заявление №7',
      })
      .expect(403);
    await ceo.api
      .post(`/client-contacts/${contact.id}/anonymize`, {
        reason: 'Заявление №7',
      })
      .expect(422);
    await owner.api
      .patch(`/client-contacts/${contact.id}`, { version: 1, isActive: false })
      .expect(200);
    const erased = dataOf<Contact>(
      await ceo.api
        .post(`/client-contacts/${contact.id}/anonymize`, {
          reason: 'Заявление №7',
        })
        .expect(200),
    );
    expect(erased.fullName).toMatch(/^Обезличенный контакт /);
    expect([erased.phone, erased.email, erased.consentDocumentRef]).toEqual([
      null,
      null,
      null,
    ]);
    expect(erased.anonymizedAt).not.toBeNull();
    await owner.api
      .patch(`/client-contacts/${contact.id}`, {
        version: erased.version,
        fullName: 'Вернуть данные',
      })
      .expect(422);
    const logs = await t.prisma.auditLog.findMany({
      where: { entityType: 'ClientContact', entityId: contact.id },
    });
    const contents = JSON.stringify(logs.map((row) => row.changes));
    for (const value of [
      'Личные данные контакта',
      'private@agency.test',
      '+7 700 123',
      'Личная ссылка',
      'Директор',
    ])
      expect(contents).not.toContain(value);
    expect(contents).toContain('[ERASED]');
    expect(
      await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } }),
    ).toEqual(beforeDeal);
    expect(
      await t.prisma.dealStageHistory.findMany({ where: { dealId: deal.id } }),
    ).toEqual(history);
  });
});
