import { AuditAction, SessionRevokeReason } from '@prisma/client';
import { Role } from '../support/roles';
import { hashPassword } from '../../src/platform/security/password';
import {
  ANOTHER_STRONG,
  STRONG,
  type UserWithPassword,
  changePassword,
  createThroughApi,
  loginWith,
  postAs,
  putRoles,
} from '../support/accounts';
import { type TestApp, createTestApp } from '../support/app';
import { MutableClock } from '../support/clock';
import { TEST_PASSWORD, createUser } from '../support/factories';
import {
  type AuthSession,
  dataOf,
  errorOf,
  getMe,
  loginAs,
  postLogin,
  postRefresh,
  sessionOf,
} from '../support/http';
import { raceOnUserLock } from '../support/locks';

describe('Защита учётных записей (e2e, SEC-15)', () => {
  const clock = new MutableClock();
  let t: TestApp;
  let admin: AuthSession;
  let ceo: AuthSession;

  beforeEach(async () => {
    t = await createTestApp({ clock });
    admin = await loginAs(t.server, t.prisma, Role.ADMIN);
    ceo = await loginAs(t.server, t.prisma, Role.CEO);
  });

  afterEach(async () => {
    await t.close();
  });

  const findUser = (id: string) =>
    t.prisma.user.findUniqueOrThrow({ where: { id } });

  const activeSessions = (userId: string) =>
    t.prisma.authSession.count({ where: { userId, revokedAt: null } });

  describe('сброс и отключение', () => {
    it('сброс выдаёт новый одноразовый пароль и завершает сессии', async () => {
      const session = await loginAs(t.server, t.prisma, Role.PERFORMER);

      const response = await postAs(
        t,
        `/users/${session.user.id}/reset-password`,
        admin,
      ).expect(200);

      const { user, oneTimePassword } = dataOf<UserWithPassword>(response);
      expect(user.mustChangePassword).toBe(true);
      await getMe(t.server, session).expect(401);
      await postLogin(t.server, user.email, TEST_PASSWORD).expect(401);
      await loginWith(t, session.user, oneTimePassword ?? '');
      const [entry] = await t.prisma.auditLog.findMany({
        where: { entityId: user.id, action: AuditAction.PASSWORD_RESET },
      });
      expect(entry).toMatchObject({
        actorUserId: admin.user.id,
        changes: null,
      });
    });

    it('отключение сразу закрывает доступ; после включения прежний пароль работает', async () => {
      const session = await loginAs(t.server, t.prisma, Role.PERFORMER);
      const { id, email } = session.user;

      await postAs(t, `/users/${id}/deactivate`, admin).expect(200);

      await getMe(t.server, session).expect(401);
      await postRefresh(t.server, session.cookie).expect(401);
      const denied = await postLogin(t.server, email, TEST_PASSWORD).expect(
        401,
      );
      expect(errorOf(denied).code).toBe('INVALID_CREDENTIALS');

      await postAs(t, `/users/${id}/activate`, admin).expect(200);

      // Включение не возвращает старые сессии
      await postRefresh(t.server, session.cookie).expect(401);
      await postLogin(t.server, email, TEST_PASSWORD).expect(200);
      const changes = (
        await t.prisma.auditLog.findMany({
          where: { entityId: id, action: AuditAction.UPDATE },
          orderBy: { id: 'asc' },
        })
      ).map((entry) => entry.changes);
      expect(changes).toEqual([
        { isActive: { from: true, to: false } },
        { isActive: { from: false, to: true } },
      ]);
    });

    it('повторное отключение ничего не меняет и не пишется в журнал', async () => {
      const user = await createUser(t.prisma, { isActive: false });

      await postAs(t, `/users/${user.id}/deactivate`, admin).expect(200);

      expect(
        await t.prisma.auditLog.count({ where: { entityId: user.id } }),
      ).toBe(0);
    });

    const ACTIONS = ['reset-password', 'deactivate', 'activate'];

    it.each(ACTIONS)(
      '%s нельзя выполнить со своей учётной записью',
      async (action) => {
        for (const actor of [admin, ceo]) {
          const response = await postAs(
            t,
            `/users/${actor.user.id}/${action}`,
            actor,
          ).expect(422);
          expect(errorOf(response).code).toBe('OWN_ACCOUNT_CHANGE_FORBIDDEN');
        }
      },
    );

    it.each(ACTIONS)(
      '%s: администратору нельзя для учётной записи с доступом к деньгам, CEO можно',
      async (action) => {
        const accountant = await loginAs(t.server, t.prisma, Role.ACCOUNTANT);
        const path = `/users/${accountant.user.id}/${action}`;
        const before = await findUser(accountant.user.id);

        const response = await postAs(t, path, admin).expect(403);

        expect(errorOf(response).code).toBe('MANAGEMENT_ACCOUNT_FORBIDDEN');
        expect(await findUser(accountant.user.id)).toEqual(before);
        await getMe(t.server, accountant).expect(200);

        await postAs(t, path, ceo).expect(200);
      },
    );
  });

  describe('первая роль с доступом к деньгам (SEC-15б)', () => {
    it('пароль, который знает администратор, и открытые им сессии перестают работать', async () => {
      const { user, password } = await createThroughApi(t, admin, [
        Role.PERFORMER,
      ]);
      // Администратор входит сам, задаёт свой пароль и ждёт, когда учётной записи выдадут роль
      const temporary = await loginWith(t, user, password);
      const intruder = sessionOf(
        await changePassword(t, temporary, password, STRONG).expect(200),
        user,
      );

      const response = await putRoles(
        t,
        user.id,
        [Role.PERFORMER, Role.FINANCIER],
        ceo,
      ).expect(200);

      await getMe(t.server, intruder).expect(401);
      await postRefresh(t.server, intruder.cookie).expect(401);
      await postLogin(t.server, user.email, STRONG).expect(401);
      await postAs(t, `/users/${user.id}/reset-password`, admin).expect(403);
      // Новый пароль знает только CEO
      const { oneTimePassword } = dataOf<UserWithPassword>(response);
      await loginWith(t, user, oneTimePassword ?? '');
      const sessions = await t.prisma.authSession.findMany({
        where: {
          userId: user.id,
          revokedReason: SessionRevokeReason.PRIVILEGED_ROLE_GRANTED,
        },
      });
      expect(sessions).toHaveLength(1);
      const actions = (
        await t.prisma.auditLog.findMany({
          where: { entityId: user.id, actorUserId: ceo.user.id },
          orderBy: { id: 'asc' },
        })
      ).map((entry) => entry.action);
      expect(actions).toEqual([AuditAction.PASSWORD_RESET, AuditAction.UPDATE]);
    });

    it('следующая такая роль и обычные роли пароль не сбрасывают', async () => {
      const accountant = await loginAs(t.server, t.prisma, Role.ACCOUNTANT);
      const { id } = accountant.user;

      for (const roles of [
        [Role.ACCOUNTANT, Role.FINANCIER],
        [Role.FINANCIER, Role.PERFORMER],
        [Role.PERFORMER],
      ]) {
        const response = await putRoles(t, id, roles, ceo).expect(200);
        expect(dataOf<UserWithPassword>(response).oneTimePassword).toBeNull();
      }
      await getMe(t.server, accountant).expect(200);
    });

    it('если роль сняли и выдали снова, пароль сбрасывается ещё раз', async () => {
      const accountant = await loginAs(t.server, t.prisma, Role.ACCOUNTANT);
      const { id } = accountant.user;
      await putRoles(t, id, [Role.PERFORMER], ceo).expect(200);
      // Теперь пароль снова может сбросить и узнать администратор
      await postAs(t, `/users/${id}/reset-password`, admin).expect(200);

      const response = await putRoles(t, id, [Role.ACCOUNTANT], ceo).expect(
        200,
      );

      expect(dataOf<UserWithPassword>(response).oneTimePassword).not.toBeNull();
    });
  });

  describe('гонки: пароль сбросили, пока проверялся старый', () => {
    /** То же, что делает сброс: новый хеш и отзыв всех сессий. */
    const resetInTransaction =
      (userId: string) =>
      async (tx: Parameters<Parameters<typeof raceOnUserLock>[3]>[0]) => {
        await tx.user.update({
          where: { id: userId },
          data: { passwordHash: await hashPassword(ANOTHER_STRONG) },
        });
        await tx.authSession.updateMany({
          where: { userId, revokedAt: null },
          data: {
            revokedAt: clock.now(),
            revokedReason: SessionRevokeReason.PRIVILEGED_ROLE_GRANTED,
          },
        });
      };

    it('вход со старым паролем не открывает сессию', async () => {
      const user = await createUser(t.prisma);

      const response = await raceOnUserLock(
        t.prisma,
        user.id,
        () => postLogin(t.server, user.email, TEST_PASSWORD),
        resetInTransaction(user.id),
      );

      expect(response.status).toBe(401);
      expect(errorOf(response).code).toBe('INVALID_CREDENTIALS');
      expect(await activeSessions(user.id)).toBe(0);
    });

    it('смена пароля в старой сессии не перезаписывает новый пароль', async () => {
      const session = await loginAs(t.server, t.prisma, Role.PERFORMER);
      const { id, email } = session.user;

      const response = await raceOnUserLock(
        t.prisma,
        id,
        () => changePassword(t, session, TEST_PASSWORD, STRONG),
        resetInTransaction(id),
      );

      expect(response.status).toBe(401);
      expect(await activeSessions(id)).toBe(0);
      await postLogin(t.server, email, STRONG).expect(401);
      await postLogin(t.server, email, ANOTHER_STRONG).expect(200);
    });

    it('вход не открывает сессию, если пользователя отключили', async () => {
      const user = await createUser(t.prisma);

      const response = await raceOnUserLock(
        t.prisma,
        user.id,
        () => postLogin(t.server, user.email, TEST_PASSWORD),
        (tx) =>
          tx.user.update({ where: { id: user.id }, data: { isActive: false } }),
      );

      expect(response.status).toBe(401);
      expect(await activeSessions(user.id)).toBe(0);
    });

    it('администратор не сбрасывает пароль, если роль с доступом к деньгам уже выдали', async () => {
      const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });
      const before = await findUser(user.id);

      const response = await raceOnUserLock(
        t.prisma,
        user.id,
        () => postAs(t, `/users/${user.id}/reset-password`, admin),
        (tx) =>
          tx.userRole.create({
            data: {
              user: { connect: { id: user.id } },
              role: { connect: { code: Role.FINANCIER } },
            },
          }),
      );

      expect(response.status).toBe(403);
      expect(await findUser(user.id)).toEqual(before);
    });
  });
});
