import { Role } from '../support/roles';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import { TEST_PASSWORD, createUser } from '../support/factories';
import { API, dataOf, errorOf, loginAs } from '../support/http';

describe('API conventions (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('health: live и ready отвечают 200 при доступной БД', async () => {
    await request(t.server).get(`${API}/health/live`).expect(200);
    const ready = await request(t.server)
      .get(`${API}/health/ready`)
      .expect(200);

    expect(dataOf<{ status: string }>(ready).status).toBe('ok');
  });

  it.each(['/api/health/live', '/api/auth/me', '/api/users', '/api/v1/health'])(
    'пути без версии и старая проверка удалены: %s → 404',
    async (path) => {
      const response = await request(t.server).get(path).expect(404);

      expect(response.headers.deprecation).toBeUndefined();
    },
  );

  it('ответы нельзя хранить в кеше: в них токены и личные данные', async () => {
    const session = await loginAs(t.server, t.prisma, Role.PERFORMER);

    const response = await request(t.server)
      .get(`${API}/auth/me`)
      .set(session.auth)
      .expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('не принимает вход через обычную форму: так её мог бы отправить чужой сайт', async () => {
    const user = await createUser(t.prisma);

    await request(t.server)
      .post(`${API}/auth/login`)
      .type('form')
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(400);
  });

  it('принимает корректный X-Request-Id от прокси и подменяет небезопасный', async () => {
    const trusted = await request(t.server)
      .get(`${API}/health/live`)
      .set('X-Request-Id', 'proxy-request-0001');
    const unsafe = await request(t.server)
      .get(`${API}/health/live`)
      .set('X-Request-Id', 'bad id with spaces');

    expect(trusted.headers['x-request-id']).toBe('proxy-request-0001');
    expect(unsafe.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('заворачивает успешный ответ в { success: true, data }', async () => {
    const session = await loginAs(t.server, t.prisma, Role.PERFORMER);

    const response = await request(t.server)
      .get(`${API}/meta/roles`)
      .set(session.auth)
      .expect(200);

    expect(response.body).toMatchObject({ success: true });
    const { items } = dataOf<{ items: { code: string }[] }>(response);
    expect(items.map(({ code }) => code).sort()).toEqual(
      Object.values(Role).sort(),
    );
  });

  it('отвечает 413 на слишком большое тело запроса', async () => {
    const response = await request(t.server)
      .post(`${API}/auth/login`)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.c', password: 'x'.repeat(2_000_000) }))
      .expect(413);

    expect(errorOf(response).code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('ставит заголовки безопасности (helmet)', async () => {
    const response = await request(t.server).get(`${API}/health/live`);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
