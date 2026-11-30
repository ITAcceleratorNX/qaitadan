import { Role } from '@prisma/client';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import { createUser } from '../support/factories';
import {
  API,
  type AuthSession,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

describe('Роли с доступом к деньгам (e2e, SEC-15, §19.1 №25)', () => {
  let t: TestApp;
  let admin: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await loginAs(t.server, t.prisma, Role.ADMIN);
  });

  afterAll(async () => {
    await t.close();
  });

  const putRoles = (id: string, body: object, session = admin) =>
    request(t.server)
      .put(`${API}/users/${id}/roles`)
      .set(session.auth)
      .send(body);

  const PRIVILEGED = [
    Role.CEO,
    Role.OPERATIONS_DIRECTOR,
    Role.SALES_HEAD,
    Role.FINANCIER,
    Role.ACCOUNTANT,
    Role.LAWYER,
  ];

  const rolesInDb = async (userId: string) =>
    (
      await t.prisma.userRole.findMany({
        where: { userId },
        orderBy: { role: 'asc' },
      })
    ).map(({ role }) => role);

  const auditCount = (entityId: string) =>
    t.prisma.auditLog.count({ where: { entityType: 'User', entityId } });

  const createWith = (email: string, roles: Role[], session: AuthSession) =>
    request(t.server).post(`${API}/users`).set(session.auth).send({
      email,
      password: 'Strong-pass-1',
      fullName: 'Новый пользователь',
      roles,
    });

  it.each(PRIVILEGED)(
    'администратор не может создать учётную запись с ролью %s, даже вместе с обычной',
    async (role) => {
      for (const roles of [[role], [Role.SALES, role]]) {
        const email = `privileged-${role.toLowerCase()}-${roles.length}@test.local`;

        const response = await createWith(email, roles, admin).expect(403);

        expect(errorOf(response).code).toBe('PRIVILEGED_ROLES_FORBIDDEN');
        expect(await t.prisma.user.count({ where: { email } })).toBe(0);
      }
    },
  );

  it.each(PRIVILEGED)(
    'администратор не может выдать %s существующей учётной записи',
    async (role) => {
      const user = await createUser(t.prisma, { roles: [Role.SALES] });

      const response = await putRoles(user.id, {
        roles: [Role.SALES, role],
      }).expect(403);

      expect(errorOf(response).code).toBe('PRIVILEGED_ROLES_FORBIDDEN');
      expect(await rolesInDb(user.id)).toEqual([Role.SALES]);
      expect(await auditCount(user.id)).toBe(0);
    },
  );

  it.each([
    ['снять роль', [Role.SALES]],
    ['добавить обычную роль', [Role.FINANCIER, Role.SALES]],
    ['сохранить тот же набор', [Role.FINANCIER]],
  ])(
    'администратор не может изменить учётную запись финансиста: %s',
    async (_name, roles) => {
      const user = await createUser(t.prisma, { roles: [Role.FINANCIER] });

      await putRoles(user.id, { roles }).expect(403);

      expect(await rolesInDb(user.id)).toEqual([Role.FINANCIER]);
      expect(await auditCount(user.id)).toBe(0);
    },
  );

  it.each([Role.CEO, Role.OPERATIONS_DIRECTOR])(
    '%s создаёт такие учётные записи, выдаёт и снимает роли; это видно в журнале',
    async (managerRole) => {
      const manager = await loginAs(t.server, t.prisma, managerRole);

      const created = await createWith(
        `accountant-by-${managerRole.toLowerCase()}@test.local`,
        [Role.ACCOUNTANT],
        manager,
      ).expect(201);
      const { id } = dataOf<{ id: string }>(created);
      await putRoles(
        id,
        { roles: [Role.ACCOUNTANT, Role.LAWYER] },
        manager,
      ).expect(200);
      await putRoles(id, { roles: [Role.PERFORMER] }, manager).expect(200);

      expect(await rolesInDb(id)).toEqual([Role.PERFORMER]);
      const entries = await t.prisma.auditLog.findMany({
        where: { entityType: 'User', entityId: id },
      });
      expect(entries.map((entry) => entry.actorUserId)).toEqual([
        manager.user.id,
        manager.user.id,
        manager.user.id,
      ]);
    },
  );

  it('CEO тоже не может менять собственные роли', async () => {
    const ceo = await loginAs(t.server, t.prisma, Role.CEO);

    const response = await putRoles(
      ceo.user.id,
      { roles: [Role.CEO, Role.ADMIN] },
      ceo,
    ).expect(422);

    expect(errorOf(response).code).toBe('OWN_ROLES_CHANGE_FORBIDDEN');
  });

  it('администратор со второй ролью CEO может выдавать такие роли', async () => {
    const both = await loginAs(t.server, t.prisma, Role.ADMIN, Role.CEO);
    const user = await createUser(t.prisma);

    await putRoles(user.id, { roles: [Role.FINANCIER] }, both).expect(200);
  });

  it('роль, выданная во время запроса администратора, уже защищена (проверка под блокировкой)', async () => {
    const user = await createUser(t.prisma, { roles: [Role.SALES] });
    const waitsForLock = async () => {
      const [row] = await t.prisma.$queryRaw<{ waiting: boolean }[]>`
        SELECT count(*) > 0 AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      return row?.waiting ?? false;
    };

    const pending = await t.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT 1 FROM "users" WHERE "id" = ${user.id}::uuid FOR NO KEY UPDATE`;
      // В массиве: сам запрос не ждём, он остановится на блокировке
      const started = [
        putRoles(user.id, { roles: [Role.TEAM_LEAD] }).then((r) => r),
      ];
      while (!(await waitsForLock())) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await tx.userRole.deleteMany({ where: { userId: user.id } });
      await tx.userRole.create({
        data: { userId: user.id, role: Role.FINANCIER },
      });
      return started;
    });
    const [response] = await Promise.all(pending);

    expect(response?.status).toBe(403);
    expect(await rolesInDb(user.id)).toEqual([Role.FINANCIER]);
  });

  it('GET /meta/roles отмечает ровно эти роли', async () => {
    const response = await request(t.server)
      .get(`${API}/meta/roles`)
      .set(admin.auth)
      .expect(200);

    const { items } = dataOf<{
      items: { code: Role; privileged: boolean }[];
    }>(response);
    const marked = items.filter((r) => r.privileged).map((r) => r.code);
    expect(marked.sort()).toEqual([...PRIVILEGED].sort());
  });
});
