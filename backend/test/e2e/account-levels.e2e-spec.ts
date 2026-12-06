import { Role } from '../support/roles';
import request from 'supertest';
import { postAs, putRoles, rolesBody } from '../support/accounts';
import { type TestApp, createTestApp } from '../support/app';
import { createUser } from '../support/factories';
import { raceOnUserLock } from '../support/locks';
import {
  API,
  type AuthSession,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

/** Полная таблица правил — в account-management.spec.ts, здесь — что API их применяет. */
describe('Уровни учётных записей (e2e, ТЗ №2, §19.1 №27)', () => {
  let t: TestApp;
  let admin: AuthSession;
  let ceo: AuthSession;
  let ops: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await loginAs(t.server, t.prisma, Role.ADMIN);
    ceo = await loginAs(t.server, t.prisma, Role.CEO);
    ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
  });

  afterAll(async () => {
    await t.close();
  });

  const MANAGEMENT = [Role.SALES_HEAD, Role.FINANCIER, Role.ACCOUNTANT];
  const SERVER = [Role.ADMIN, Role.CEO, Role.OPERATIONS_DIRECTOR];
  const ARCHIVED = [Role.SALES, Role.LAWYER];

  const rolesInDb = async (userId: string) =>
    (
      await t.prisma.userRole.findMany({
        where: { userId },
        select: { role: { select: { code: true } } },
        orderBy: { role: { code: 'asc' } },
      })
    ).map(({ role }) => role.code);

  const auditCount = (entityId: string) =>
    t.prisma.auditLog.count({ where: { entityType: 'User', entityId } });

  let sequence = 0;
  function createWith(roles: Role[], session: AuthSession) {
    sequence += 1;
    const email = `level${sequence}@test.local`;
    const response = postAs(t, '/users', session, {
      email,
      fullName: 'Новый пользователь',
      roles: rolesBody(t, roles),
    });
    return { email, response };
  }

  /** Ни создать, ни выдать существующей учётной записи; в базе и журнале ничего нет. */
  async function expectCannotGrant(
    role: Role,
    session: AuthSession,
    status: number,
    code: string,
  ) {
    for (const roles of [[role], [Role.PERFORMER, role]]) {
      const { email, response } = createWith(roles, session);
      const created = await response.expect(status);
      expect(errorOf(created).code).toBe(code);
      expect(await t.prisma.user.count({ where: { email } })).toBe(0);
    }

    const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });
    const changed = await putRoles(
      t,
      user.id,
      [Role.PERFORMER, role],
      session,
    ).expect(status);
    expect(errorOf(changed).code).toBe(code);
    expect(await rolesInDb(user.id)).toEqual([Role.PERFORMER]);
    expect(await auditCount(user.id)).toBe(0);
  }

  it.each(MANAGEMENT)('администратор не выдаёт %s', async (role) => {
    await expectCannotGrant(role, admin, 403, 'MANAGEMENT_ACCOUNT_FORBIDDEN');
  });

  it.each(SERVER)('через API никто не выдаёт %s', async (role) => {
    const everyone = await loginAs(t.server, t.prisma, ...Object.values(Role));
    for (const session of [admin, ceo, ops, everyone]) {
      await expectCannotGrant(role, session, 403, 'SERVER_ACCOUNT_FORBIDDEN');
    }
  });

  it.each(ARCHIVED)('архивную роль %s не выдаёт никто', async (role) => {
    for (const session of [admin, ceo, ops]) {
      await expectCannotGrant(role, session, 422, 'ROLE_ARCHIVED');
    }
  });

  it('CEO и опер. директор не управляют обычными учётными записями', async () => {
    for (const session of [ceo, ops]) {
      const { response } = createWith([Role.PERFORMER], session);
      const created = await response.expect(403);
      expect(errorOf(created).code).toBe('STANDARD_ACCOUNT_FORBIDDEN');

      const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });
      await putRoles(t, user.id, [Role.TEAM_LEAD], session).expect(403);
      for (const action of ['reset-password', 'deactivate', 'activate']) {
        await postAs(t, `/users/${user.id}/${action}`, session).expect(403);
      }
      expect(await rolesInDb(user.id)).toEqual([Role.PERFORMER]);
    }
  });

  it.each(SERVER)(
    'учётную запись с ролью %s нельзя изменить через API, даже сняв роль',
    async (role) => {
      const user = await createUser(t.prisma, { roles: [role] });
      const before = await t.prisma.user.findUniqueOrThrow({
        where: { id: user.id },
      });

      for (const session of [admin, ceo, ops]) {
        const response = await putRoles(
          t,
          user.id,
          [Role.PERFORMER],
          session,
        ).expect(403);
        expect(errorOf(response).code).toBe('SERVER_ACCOUNT_FORBIDDEN');
        for (const action of ['reset-password', 'deactivate', 'activate']) {
          await postAs(t, `/users/${user.id}/${action}`, session).expect(403);
        }
      }

      expect(await rolesInDb(user.id)).toEqual([role]);
      expect(await auditCount(user.id)).toBe(0);
      expect(
        await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
      ).toEqual(before);
    },
  );

  it.each([
    ['снять роль', [Role.PERFORMER]],
    ['добавить обычную роль', [Role.FINANCIER, Role.PERFORMER]],
    ['сохранить тот же набор', [Role.FINANCIER]],
  ])(
    'администратор не может изменить учётную запись финансиста: %s',
    async (_name, roles) => {
      const user = await createUser(t.prisma, { roles: [Role.FINANCIER] });

      await putRoles(t, user.id, roles, admin).expect(403);

      expect(await rolesInDb(user.id)).toEqual([Role.FINANCIER]);
      expect(await auditCount(user.id)).toBe(0);
    },
  );

  it('CEO и опер. директор создают такие учётные записи, выдают и снимают роли; это видно в журнале', async () => {
    for (const manager of [ceo, ops]) {
      const { response } = createWith([Role.ACCOUNTANT], manager);
      const { id } = dataOf<{ user: { id: string } }>(
        await response.expect(201),
      ).user;
      await putRoles(t, id, [Role.ACCOUNTANT, Role.SALES_HEAD], manager).expect(
        200,
      );
      await putRoles(t, id, [Role.PERFORMER], manager).expect(200);
      // Последней защищённой роли больше нет: теперь это учётная запись администратора
      await putRoles(t, id, [Role.ACCOUNTANT], manager).expect(200);
      await putRoles(t, id, [Role.PERFORMER], manager).expect(200);
      await putRoles(t, id, [Role.TEAM_LEAD], manager).expect(403);
      await putRoles(t, id, [Role.TEAM_LEAD], admin).expect(200);

      expect(await rolesInDb(id)).toEqual([Role.TEAM_LEAD]);
      const entries = await t.prisma.auditLog.findMany({
        where: { entityType: 'User', entityId: id, action: 'UPDATE' },
        orderBy: { id: 'asc' },
      });
      expect(entries.map((entry) => entry.actorUserId)).toEqual([
        ...Array<string>(4).fill(manager.user.id),
        admin.user.id,
      ]);
      expect(entries.every((entry) => entry.reason === null)).toBe(true);
    }
  });

  it('закрытую роль можно только снять; без других ролей это делает администратор', async () => {
    const user = await createUser(t.prisma, { roles: [Role.SALES] });

    await putRoles(t, user.id, [Role.PERFORMER], ceo).expect(403);
    await putRoles(t, user.id, [Role.PERFORMER], admin).expect(200);
    const again = await putRoles(
      t,
      user.id,
      [Role.PERFORMER, Role.SALES],
      admin,
    ).expect(422);

    expect(errorOf(again).code).toBe('ROLE_ARCHIVED');
    expect(await rolesInDb(user.id)).toEqual([Role.PERFORMER]);
  });

  it('учётная запись только с архивной ролью входит, но ничего не открывает', async () => {
    for (const role of ARCHIVED) {
      const session = await loginAs(t.server, t.prisma, role);

      const me = await request(t.server)
        .get(`${API}/auth/me`)
        .set(session.auth)
        .expect(200);
      expect(dataOf<{ grants: unknown[] }>(me).grants).toEqual([]);
      for (const path of ['/catalog/services', '/employees', '/documents']) {
        await request(t.server)
          .get(`${API}${path}`)
          .set(session.auth)
          .expect(403);
      }
    }
  });

  it('CEO тоже не может менять собственные роли', async () => {
    const response = await putRoles(
      t,
      ceo.user.id,
      [Role.CEO, Role.FINANCIER],
      ceo,
    ).expect(422);

    expect(errorOf(response).code).toBe('OWN_ROLES_CHANGE_FORBIDDEN');
  });

  it.each([Role.FINANCIER, Role.CEO])(
    'роль %s, выданная во время запроса администратора, уже защищена (проверка под блокировкой)',
    async (role) => {
      const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });

      const response = await raceOnUserLock(
        t.prisma,
        user.id,
        () => putRoles(t, user.id, [Role.TEAM_LEAD], admin),
        async (tx) => {
          await tx.userRole.deleteMany({ where: { userId: user.id } });
          await tx.userRole.create({
            data: {
              user: { connect: { id: user.id } },
              role: { connect: { code: role } },
            },
          });
        },
      );

      expect(response.status).toBe(403);
      expect(await rolesInDb(user.id)).toEqual([role]);
    },
  );

  it('GET /roles и /users возвращают уровни', async () => {
    const roles = await request(t.server)
      .get(`${API}/roles`)
      .set(admin.auth)
      .expect(200);
    const items =
      dataOf<{ id: string; level: string; isActive: boolean }[]>(roles);
    const codeOf = new Map(
      Object.entries(t.roles).map(([code, id]) => [id, code]),
    );
    const codes = (keep: (role: (typeof items)[number]) => boolean) =>
      items
        .filter(keep)
        .map(({ id }) => codeOf.get(id))
        .sort();
    expect(codes(({ level }) => level === 'SERVER')).toEqual(
      [...SERVER].sort(),
    );
    expect(codes(({ level }) => level === 'MANAGEMENT')).toEqual(
      [...MANAGEMENT].sort(),
    );
    expect(codes(({ isActive }) => !isActive)).toEqual([...ARCHIVED].sort());

    const target = await createUser(t.prisma, {
      roles: [Role.PERFORMER, Role.ACCOUNTANT],
    });
    const users = await request(t.server)
      .get(`${API}/users`)
      .set(admin.auth)
      .expect(200);
    const list = dataOf<{ id: string; level: string }[]>(users);
    expect(list.find(({ id }) => id === target.id)?.level).toBe('MANAGEMENT');
    expect(list.find(({ id }) => id === admin.user.id)?.level).toBe('SERVER');
  });
});
