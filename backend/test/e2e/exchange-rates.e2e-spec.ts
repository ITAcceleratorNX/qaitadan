import { Role } from '../support/roles';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import {
  API,
  type AuthSession,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

const ANY_ID = '00000000-0000-4000-8000-000000000000';

describe('Курсы валют (e2e)', () => {
  let t: TestApp;
  let ops: AuthSession;
  let ceo: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
    ceo = await loginAs(t.server, t.prisma, Role.CEO);
  });

  afterAll(async () => {
    await t.close();
  });

  const PATH = `${API}/references`;

  const get = (path: string, session = ops) =>
    request(t.server).get(`${PATH}/${path}`).set(session.auth);

  const post = (path: string, body: object, session = ops) =>
    request(t.server).post(`${PATH}/${path}`).set(session.auth).send(body);

  const patch = (path: string, body: object, session = ops) =>
    request(t.server).patch(`${PATH}/${path}`).set(session.auth).send(body);

  const rate = (overrides: object = {}) => ({
    currency: 'USD',
    rateDate: '2026-12-01',
    rateToKzt: '520.15',
    ...overrides,
  });

  it('опер. директор добавляет и исправляет курс; точность не теряется', async () => {
    const created = dataOf<{ id: string }>(
      await post(
        'exchange-rates',
        rate({ currency: 'EUR', rateToKzt: '123456789012.123456' }),
      ).expect(201),
    );
    expect(created).toMatchObject({
      currency: 'EUR',
      rateDate: '2026-12-01',
      rateToKzt: '123456789012.123456',
      source: 'MANUAL',
    });

    const corrected = await patch(`exchange-rates/${created.id}`, {
      rateToKzt: '560.5',
    }).expect(200);

    expect(dataOf<object>(corrected)).toMatchObject({ rateToKzt: '560.5' });
    expect(await auditChanges(t, 'ExchangeRate', created.id)).toEqual([
      { rateToKzt: { from: '123456789012.123456', to: '560.5' } },
    ]);
  });

  it('на валюту и дату — один курс; валюту и дату изменить нельзя', async () => {
    const { id } = dataOf<{ id: string }>(
      await post('exchange-rates', rate()).expect(201),
    );

    const duplicate = await post(
      'exchange-rates',
      rate({ rateToKzt: '1' }),
    ).expect(409);
    expect(errorOf(duplicate).code).toBe('EXCHANGE_RATE_EXISTS');
    await patch(`exchange-rates/${id}`, {
      rateToKzt: '1',
      rateDate: '2026-12-02',
    }).expect(400);
  });

  it('список: новые сверху, фильтры по валюте и датам включают границы', async () => {
    for (const rateDate of ['2025-01-01', '2025-01-02', '2025-01-03']) {
      await post('exchange-rates', rate({ currency: 'CNY', rateDate })).expect(
        201,
      );
    }
    const dates = async (query: string) =>
      dataOf<{ items: { rateDate: string }[] }>(
        await get(`exchange-rates?currency=CNY${query}`).expect(200),
      ).items.map(({ rateDate }) => rateDate);

    expect(await dates('')).toEqual(['2025-01-03', '2025-01-02', '2025-01-01']);
    expect(await dates('&from=2025-01-02&to=2025-01-02')).toEqual([
      '2025-01-02',
    ]);
  });

  it.each<[string, object]>([
    ['тенге', { currency: 'KZT' }],
    ['несуществующая валюта', { currency: 'USX' }],
    ['валюта строчными', { currency: 'usd' }],
    ['несуществующая дата', { rateDate: '2026-02-30' }],
    ['дата со временем', { rateDate: '2026-12-01T00:00:00Z' }],
    ['курс 0', { rateToKzt: '0.000000' }],
    ['отрицательный курс', { rateToKzt: '-5' }],
    ['курс числом', { rateToKzt: 520.15 }],
    ['больше шести знаков', { rateToKzt: '1.1234567' }],
    ['чужой источник', { source: 'NBRK' }],
  ])('не принимает: %s', async (_name, overrides) => {
    await post('exchange-rates', rate(overrides)).expect(400);
  });

  it('менять курсы может только опер. директор', async () => {
    const financier = await loginAs(t.server, t.prisma, Role.FINANCIER);
    for (const session of [ceo, financier]) {
      await get('exchange-rates', session).expect(200);
      await post('exchange-rates', rate(), session).expect(403);
      await patch(
        `exchange-rates/${ANY_ID}`,
        { rateToKzt: '1' },
        session,
      ).expect(403);
    }
    await patch(`exchange-rates/${ANY_ID}`, { rateToKzt: '1' }).expect(404);
  });
});
