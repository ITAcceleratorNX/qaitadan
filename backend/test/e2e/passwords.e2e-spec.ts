import { AuditAction } from '@prisma/client';
import { Role } from '../support/roles';
import request from 'supertest';
import {
  STRONG,
  changePassword,
  createThroughApi,
  loginWith,
} from '../support/accounts';
import { type TestApp, createTestApp } from '../support/app';
import { MutableClock } from '../support/clock';
import { TEST_PASSWORD } from '../support/factories';
import {
  API,
  type AuthSession,
  dataOf,
  errorOf,
  getMe,
  loginAs,
  postLogin,
  postRefresh,
  sessionOf,
} from '../support/http';

describe('Одноразовый пароль и смена пароля (e2e)', () => {
  const clock = new MutableClock();
  let t: TestApp;
  let admin: AuthSession;

  beforeEach(async () => {
    t = await createTestApp({ clock });
    admin = await loginAs(t.server, t.prisma, Role.ADMIN);
  });

  afterEach(async () => {
    await t.close();
  });

  describe('одноразовый пароль', () => {
    it('даёт войти, но до смены доступны только свой профиль и смена пароля', async () => {
      const { user, password } = await createThroughApi(t, admin, [
        Role.TEAM_LEAD,
      ]);

      const session = await loginWith(t, user, password);

      const me = await getMe(t.server, session).expect(200);
      expect(dataOf<unknown>(me)).toMatchObject({
        mustChangePassword: true,
        grants: [],
      });
      for (const path of ['/users', '/employees', '/catalog/services']) {
        const response = await request(t.server)
          .get(`${API}${path}`)
          .set(session.auth)
          .expect(403);
        expect(errorOf(response).code).toBe('PASSWORD_CHANGE_REQUIRED');
      }
    });

    it('после смены права появляются сразу, одноразовый пароль и старая сессия не работают', async () => {
      const { user, password } = await createThroughApi(t, admin, [
        Role.TEAM_LEAD,
      ]);
      const temporary = await loginWith(t, user, password);

      const response = await changePassword(
        t,
        temporary,
        password,
        STRONG,
      ).expect(200);

      const session = sessionOf(response, user);
      expect(dataOf<unknown>(response)).toMatchObject({
        user: { mustChangePassword: false },
      });
      await request(t.server)
        .get(`${API}/employees`)
        .set(session.auth)
        .expect(200);
      await getMe(t.server, temporary).expect(401);
      await postRefresh(t.server, temporary.cookie).expect(401);
      await postLogin(t.server, user.email, password).expect(401);
      await postLogin(t.server, user.email, STRONG).expect(200);
    });

    it('через 72 часа не подходит ни для входа, ни для смены', async () => {
      const { user, password } = await createThroughApi(t, admin, [
        Role.PERFORMER,
      ]);
      const session = await loginWith(t, user, password);
      clock.advance({ hours: 73 });

      const loginResponse = await postLogin(
        t.server,
        user.email,
        password,
      ).expect(401);
      const changeResponse = await changePassword(
        t,
        session,
        password,
        STRONG,
      ).expect(401);

      expect(errorOf(loginResponse).code).toBe('TEMPORARY_PASSWORD_EXPIRED');
      expect(errorOf(changeResponse).code).toBe('TEMPORARY_PASSWORD_EXPIRED');
      // С неверным паролем ответ обычный: существование email не раскрывается
      const wrong = await postLogin(t.server, user.email, 'wrong').expect(401);
      expect(errorOf(wrong).code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('смена пароля', () => {
    it('завершает все сессии, открывает новую и пишется в журнал без паролей', async () => {
      const session = await loginAs(t.server, t.prisma, Role.PERFORMER);
      const other = await loginWith(t, session.user, TEST_PASSWORD);

      const response = await changePassword(
        t,
        session,
        TEST_PASSWORD,
        STRONG,
      ).expect(200);

      await getMe(t.server, sessionOf(response, session.user)).expect(200);
      await getMe(t.server, session).expect(401);
      await getMe(t.server, other).expect(401);
      const entries = await t.prisma.auditLog.findMany({
        where: {
          entityId: session.user.id,
          action: AuditAction.PASSWORD_CHANGE,
        },
      });
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        actorUserId: session.user.id,
        changes: null,
      });
    });

    it('без точки над «й» одним или двумя символами: пароль подходит (Unicode)', async () => {
      const session = await loginAs(t.server, t.prisma, Role.PERFORMER);
      const phrase = 'зелёный йогурт летит домой';
      await changePassword(
        t,
        session,
        TEST_PASSWORD,
        phrase.normalize('NFD'),
      ).expect(200);

      await postLogin(
        t.server,
        session.user.email,
        phrase.normalize('NFC'),
      ).expect(200);
    });

    it.each([
      ['короткий', 'кот-12#Z', 'PASSWORD_LENGTH_INVALID'],
      ['длиннее 72 байт', 'щ'.repeat(37), 'PASSWORD_LENGTH_INVALID'],
      ['простой', 'йцукенгшщз', 'PASSWORD_TOO_WEAK'],
      ['опубликованный в репозитории', 'OpsDirector1!', 'PASSWORD_TOO_WEAK'],
      ['тот же', TEST_PASSWORD, 'PASSWORD_REUSED'],
    ])('отклоняет новый пароль: %s', async (_name, password, code) => {
      const session = await loginAs(t.server, t.prisma, Role.PERFORMER);

      const response = await changePassword(
        t,
        session,
        TEST_PASSWORD,
        password,
      ).expect(422);

      expect(errorOf(response).code).toBe(code);
      await getMe(t.server, session).expect(200);
    });

    it('украденным access-токеном нельзя подобрать текущий пароль', async () => {
      const session = await loginAs(t.server, t.prisma, Role.PERFORMER);

      for (let i = 0; i < 5; i += 1) {
        const response = await changePassword(
          t,
          session,
          'wrong-password',
          STRONG,
        ).expect(422);
        expect(errorOf(response).code).toBe('CURRENT_PASSWORD_INVALID');
      }

      await changePassword(t, session, TEST_PASSWORD, STRONG).expect(429);
    });
  });
});
