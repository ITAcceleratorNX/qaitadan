import { AuditAction, Role, SessionRevokeReason } from '@prisma/client';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import { MutableClock } from '../support/clock';
import { TEST_PASSWORD, createUser } from '../support/factories';
import {
  API,
  APP_ORIGIN,
  type AuthSession,
  cookieOf,
  dataOf,
  errorOf,
  getMe,
  loginAs,
  postLogin,
  postRefresh,
  sessionOf,
  setCookieOf,
} from '../support/http';

describe('Сессии (e2e, SEC-6)', () => {
  const clock = new MutableClock();
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ clock });
  });

  afterAll(async () => {
    await t.close();
  });

  const login = () => loginAs(t.server, t.prisma, Role.PERFORMER);

  const loginAgain = async ({ user }: AuthSession) =>
    sessionOf(
      await postLogin(t.server, user.email, TEST_PASSWORD).expect(200),
      user,
    );

  const sessionsOf = (userId: string) =>
    t.prisma.authSession.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });

  const actionsOf = async (entityId: string) =>
    (
      await t.prisma.auditLog.findMany({
        where: { entityId },
        orderBy: { id: 'asc' },
      })
    ).map(({ action }) => action);

  const post = (path: string, { auth }: AuthSession) =>
    request(t.server).post(`${API}${path}`).set(auth);

  describe('refresh-cookie', () => {
    it('недоступна скриптам, уходит только в /auth и только с нашего сайта', async () => {
      const user = await createUser(t.prisma);

      const response = await postLogin(t.server, user.email, TEST_PASSWORD);

      const attributes = setCookieOf(response)?.split('; ').slice(1);
      expect(attributes).toEqual(
        expect.arrayContaining([
          'Path=/api/v1/auth',
          'HttpOnly',
          'SameSite=Strict',
        ]),
      );
      const expires = attributes?.find((a) => a.startsWith('Expires='));
      const days =
        (Date.parse(expires?.slice('Expires='.length) ?? '') -
          clock.now().getTime()) /
        86_400_000;
      expect(days).toBeCloseTo(14, 1);
    });

    it('токена нет в теле ответа, а в базе только его хеш', async () => {
      const user = await createUser(t.prisma);

      const response = await postLogin(t.server, user.email, TEST_PASSWORD);

      const token = decodeURIComponent(cookieOf(response).split('=')[1] ?? '');
      const [id = '', secret = ''] = token.split('.');
      const [session] = await sessionsOf(user.id);
      expect(session?.id).toBe(id);
      expect(secret).toHaveLength(43);
      expect(JSON.stringify(response.body)).not.toContain(secret);
      expect(JSON.stringify(session)).not.toContain(secret);
      expect(session?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe('обновление', () => {
    it('меняет refresh-токен, выдаёт access-токен и не продлевает сессию', async () => {
      const first = await login();
      const [before] = await sessionsOf(first.user.id);
      clock.advance({ minutes: 20 });

      const response = await postRefresh(t.server, first.cookie).expect(200);

      const second = sessionOf(response, first.user);
      expect(second.cookie).not.toBe(first.cookie);
      expect(dataOf<{ user: { id: string } }>(response).user.id).toBe(
        first.user.id,
      );
      await getMe(t.server, second).expect(200);
      const sessions = await sessionsOf(first.user.id);
      expect(sessions).toHaveLength(1);
      expect(sessions[0]?.expiresAt).toEqual(before?.expiresAt);
    });

    it('повтор старого токена — признак кражи: сессия сразу отзывается целиком', async () => {
      const stolen = await login();
      const current = sessionOf(
        await postRefresh(t.server, stolen.cookie).expect(200),
        stolen.user,
      );
      const untouched = await loginAgain(stolen);
      clock.advance({ minutes: 1 });

      const response = await postRefresh(t.server, stolen.cookie).expect(401);

      expect(errorOf(response).code).toBe('SESSION_EXPIRED');
      // Не работает ни новый refresh-токен, ни ещё не истёкший access-токен
      await postRefresh(t.server, current.cookie).expect(401);
      await getMe(t.server, current).expect(401);
      // Другое устройство пользователя не страдает
      await getMe(t.server, untouched).expect(200);
      const [revoked] = await sessionsOf(stolen.user.id);
      expect(revoked?.revokedReason).toBe(SessionRevokeReason.TOKEN_REUSE);
      expect(await actionsOf(stolen.user.id)).toContain(
        AuditAction.SESSION_REUSE_DETECTED,
      );
    });

    it('кража обнаруживается, даже если токен с тех пор обновляли много раз', async () => {
      const stolen = await login();
      let current = stolen;
      for (let i = 0; i < 3; i += 1) {
        clock.advance({ minutes: 1 });
        current = sessionOf(
          await postRefresh(t.server, current.cookie).expect(200),
          stolen.user,
        );
      }

      await postRefresh(t.server, stolen.cookie).expect(401);

      await getMe(t.server, current).expect(401);
    });

    it('вкладки обновляют сессию одновременно: новый токен один, никто не выходит', async () => {
      const session = await login();

      const responses = await Promise.all(
        Array.from({ length: 8 }, () => postRefresh(t.server, session.cookie)),
      );

      expect(responses.map((r) => r.status)).toEqual(
        Array<number>(8).fill(200),
      );
      const withCookie = responses.filter((r) => setCookieOf(r));
      expect(withCookie).toHaveLength(1);
      const [winner] = withCookie;
      if (!winner) throw new Error('No response rotated the token');
      clock.advance({ minutes: 1 });
      await postRefresh(t.server, cookieOf(winner)).expect(200);
    });

    it('предыдущий токен принимается 10 секунд и не создаёт вторую цепочку', async () => {
      const first = await login();
      const second = sessionOf(
        await postRefresh(t.server, first.cookie).expect(200),
        first.user,
      );
      clock.advance({ seconds: 9 });

      const repeated = await postRefresh(t.server, first.cookie).expect(200);
      expect(setCookieOf(repeated)).toBeUndefined();

      clock.advance({ seconds: 2 });
      await postRefresh(t.server, first.cookie).expect(401);
      await postRefresh(t.server, second.cookie).expect(401);
    });

    it('через 14 дней нужен новый вход, даже если сессией постоянно пользовались', async () => {
      let session = await login();
      for (let day = 1; day <= 13; day += 1) {
        clock.advance({ hours: 24 });
        session = sessionOf(
          await postRefresh(t.server, session.cookie).expect(200),
          session.user,
        );
      }
      await getMe(t.server, session).expect(200);

      clock.advance({ hours: 25 });

      await getMe(t.server, session).expect(401);
      await postRefresh(t.server, session.cookie).expect(401);
    });

    it.each([
      ['без cookie', undefined],
      ['мусор', 'qaitadan_refresh=not-a-token'],
      [
        'несуществующая сессия',
        `qaitadan_refresh=00000000-0000-4000-8000-000000000000.${'a'.repeat(43)}`,
      ],
      [
        'попытка SQL-инъекции',
        `qaitadan_refresh=${encodeURIComponent(`x' OR '1'='1.${'a'.repeat(43)}`)}`,
      ],
      ['объект вместо строки', 'qaitadan_refresh=j%3A%7B%22a%22%3A1%7D'],
    ])('отклоняет неверный токен: %s', async (_name, cookie) => {
      const call = request(t.server)
        .post(`${API}/auth/refresh`)
        .set('Origin', APP_ORIGIN);

      const response = await (cookie ? call.set('Cookie', cookie) : call);

      expect(response.status).toBe(401);
      expect(errorOf(response).code).toBe('SESSION_EXPIRED');
    });

    it.each([
      ['чужой сайт', 'https://evil.example'],
      ['похожий адрес', `${APP_ORIGIN}.evil.example`],
      ['другой порт', 'http://localhost:9999'],
      ['null (песочница iframe)', 'null'],
      ['без заголовка', undefined],
    ])(
      'отклоняет запрос с неизвестного сайта (CSRF): %s',
      async (_name, origin) => {
        const session = await login();
        const call = request(t.server)
          .post(`${API}/auth/refresh`)
          .set('Cookie', session.cookie);

        const response = await (origin ? call.set('Origin', origin) : call);

        expect(response.status).toBe(403);
        expect(errorOf(response).code).toBe('UNTRUSTED_ORIGIN');
        // Токен не израсходован: сессия пользователя продолжает работать
        await postRefresh(t.server, session.cookie).expect(200);
      },
    );
  });

  describe('выход', () => {
    it('сразу завершает текущую сессию и очищает cookie, другие работают', async () => {
      const phone = await login();
      const laptop = await loginAgain(phone);

      const response = await post('/auth/logout', phone).expect(204);

      expect(setCookieOf(response)).toMatch(/^qaitadan_refresh=;/);
      expect(setCookieOf(response)).toContain('Path=/api/v1/auth');
      await getMe(t.server, phone).expect(401);
      await postRefresh(t.server, phone.cookie).expect(401);
      await getMe(t.server, laptop).expect(200);
      expect(await actionsOf(phone.user.id)).toEqual([
        AuditAction.LOGIN,
        AuditAction.LOGIN,
        AuditAction.LOGOUT,
      ]);
    });

    it('на всех устройствах завершает все сессии, но только свои', async () => {
      const phone = await login();
      const laptop = await loginAgain(phone);
      const other = await login();

      await post('/auth/logout-all', phone).expect(204);

      for (const session of [phone, laptop]) {
        await getMe(t.server, session).expect(401);
        await postRefresh(t.server, session.cookie).expect(401);
      }
      await getMe(t.server, other).expect(200);
    });

    it('первая причина отзыва сохраняется', async () => {
      const session = await login();
      await post('/auth/logout', session).expect(204);
      const again = await loginAgain(session);
      await post('/auth/logout-all', again).expect(204);

      const reasons = (await sessionsOf(session.user.id)).map(
        (s) => s.revokedReason,
      );
      expect(reasons.sort()).toEqual([
        SessionRevokeReason.LOGOUT,
        SessionRevokeReason.LOGOUT_ALL,
      ]);
    });
  });

  it('завершённые сессии хранятся 90 дней, потом удаляются при следующем входе', async () => {
    const first = await login();
    clock.advance({ hours: 24 * (14 + 89) });
    await loginAgain(first);
    expect(await sessionsOf(first.user.id)).toHaveLength(2);
    clock.advance({ hours: 24 * 2 });

    await loginAgain(first);

    const left = await sessionsOf(first.user.id);
    expect(left).toHaveLength(2);
    expect(left.every((s) => !first.cookie.includes(s.id))).toBe(true);
  });

  it('вход сохраняет время, IP и устройство, но не меняет updated_at', async () => {
    const user = await createUser(t.prisma);

    await request(t.server)
      .post(`${API}/auth/login`)
      .set('User-Agent', `Browser ${'x'.repeat(400)}`)
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(200);

    const updated = await t.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(updated.lastLoginAt).not.toBeNull();
    expect(updated.updatedAt).toEqual(user.updatedAt);
    const [session] = await sessionsOf(user.id);
    expect(session?.ip).toMatch(/127\.0\.0\.1|::1/);
    expect(session?.userAgent).toHaveLength(255);
    const entry = await t.prisma.auditLog.findFirstOrThrow({
      where: { entityId: user.id, action: AuditAction.LOGIN },
    });
    expect(entry.actorUserId).toBe(user.id);
    expect(entry.ip).toBe(session?.ip);
  });
});

// Отдельный блок: два приложения в одном процессе одновременно не работают
describe('Refresh-cookie в staging и production (e2e, SEC-6)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({
      env: { NODE_ENV: 'staging', APP_ORIGIN: 'https://crm.test.kz' },
    });
  });

  afterAll(async () => {
    await t.close();
  });

  it('отправляется только по HTTPS', async () => {
    const user = await createUser(t.prisma);

    const response = await postLogin(t.server, user.email, TEST_PASSWORD);

    expect(setCookieOf(response)).toContain('; Secure');
  });
});
