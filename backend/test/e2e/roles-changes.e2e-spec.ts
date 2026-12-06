import { type TestApp, createTestApp } from '../support/app';
import { createUser } from '../support/factories';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  getMe,
  loginAs,
} from '../support/http';
import {
  CLIENTS_READ,
  CLIENTS_WRITE,
  REASON,
  type RoleView,
  createRole,
  getRole,
  grantDirectly,
  loginWithRole,
  roleIdOf,
} from '../support/role-settings';
import { Role } from '../support/roles';

interface DiffView {
  level: { from: string | null; to: string };
  holders: number;
  grants: { added: unknown[]; changed: unknown[]; removed: unknown[] };
  problems: { code: string; message: string }[];
}

/** Изменение и архив ролей (§5 плана ролей): журнал, запреты, держатели. */
describe('Изменение и архив ролей (e2e)', () => {
  let t: TestApp;
  let ceo: ApiClient;
  let ops: ApiClient;

  beforeAll(async () => {
    t = await createTestApp();
    const as = async (role: Role) =>
      clientFor(t.server, await loginAs(t.server, t.prisma, role));
    ceo = await as(Role.CEO);
    ops = await as(Role.OPERATIONS_DIRECTOR);
  });

  afterAll(async () => {
    await t.close();
  });

  const roleEvents = (entityId: string) =>
    t.prisma.auditLog.findMany({
      where: { entityType: 'Role', entityId },
      orderBy: { id: 'asc' },
    });

  describe('изменение', () => {
    it('права заменяются целиком, журнал — до и после, версия растёт', async () => {
      const role = await createRole(ceo, { grants: [CLIENTS_READ] });

      const updated = dataOf<RoleView>(
        await ops
          .patch(`/roles/${role.id}`, {
            version: role.version,
            reason: REASON,
            grants: [{ resource: 'team', level: 'READ', scope: 'ALL' }],
          })
          .expect(200),
      );
      const stale = await ceo
        .patch(`/roles/${role.id}`, { version: role.version, reason: REASON })
        .expect(409);

      expect(updated.version).toBe(role.version + 1);
      expect(updated.name).toBe(role.name);
      expect(errorOf(stale).code).toBe('CONCURRENT_MODIFICATION');
      const [, event] = await roleEvents(role.id);
      expect(event).toMatchObject({ action: 'UPDATE', reason: REASON });
      expect(event?.changes).toEqual({
        grants: {
          from: [CLIENTS_READ],
          to: [{ resource: 'team', level: 'READ', scope: 'ALL' }],
        },
      });
    });

    it('системную роль не изменить, не отправить в архив и не посмотреть изменения', async () => {
      const id = await roleIdOf(t, Role.CEO);

      for (const response of [
        await ceo.patch(`/roles/${id}`, {
          version: 1,
          reason: REASON,
          name: 'Босс',
        }),
        await ceo.post(`/roles/${id}/archive`, { reason: REASON }),
        await ceo.post(`/roles/${id}/preview`, { grants: [] }),
      ]) {
        expect(response.status).toBe(422);
        expect(errorOf(response).code).toBe('ROLE_SYSTEM_READONLY');
      }
    });

    it('роль с держателями: повысить уровень и сменить режим нельзя, понизить — можно', async () => {
      const role = await createRole(ceo, { grants: [CLIENTS_READ] });
      const user = await createUser(t.prisma, { roles: [] });
      await grantDirectly(t, user.id, role.id);
      const change = (body: object) =>
        ceo.patch(`/roles/${role.id}`, {
          version: role.version,
          reason: REASON,
          ...body,
        });

      const raise = await change({ grants: [CLIENTS_WRITE] }).expect(422);
      const mode = await change({ directionMode: 'ON_ASSIGNMENT' }).expect(422);
      const preview = dataOf<DiffView>(
        await ceo
          .post(`/roles/${role.id}/preview`, { grants: [CLIENTS_WRITE] })
          .expect(200),
      );

      expect(errorOf(raise).code).toBe('ROLE_LEVEL_RAISE_HAS_HOLDERS');
      expect(errorOf(mode).code).toBe('ROLE_DIRECTION_MODE_HAS_HOLDERS');
      expect(preview).toMatchObject({
        holders: 1,
        level: { from: 'STANDARD', to: 'MANAGEMENT' },
        grants: {
          changed: [
            { resource: 'clients', scope: 'ALL', from: 'READ', to: 'WRITE' },
          ],
        },
      });
      await change({ grants: [] }).expect(200);
    });
  });

  it('архив: выдать нельзя, у держателя роль остаётся; восстановление возвращает выдачу', async () => {
    const id = await roleIdOf(t, Role.ACCOUNTANT);
    const holder = await createUser(t.prisma, { roles: [Role.ACCOUNTANT] });
    const other = await createUser(t.prisma, { roles: [Role.PERFORMER] });
    const grant = () =>
      ceo.put(`/users/${other.id}/roles`, {
        roles: [{ role: Role.ACCOUNTANT }],
      });

    const archived = dataOf<RoleView>(
      await ceo.post(`/roles/${id}/archive`, { reason: REASON }).expect(200),
    );
    const refused = await grant().expect(422);
    const kept = await t.prisma.userRole.count({
      where: { userId: holder.id, roleId: id },
    });
    await ceo.post(`/roles/${id}/restore`, { reason: REASON }).expect(200);
    await grant().expect(200);

    expect(archived).toMatchObject({ isActive: false, holders: 1 });
    expect(errorOf(refused).code).toBe('ROLE_ARCHIVED');
    expect(kept).toBe(1);
    expect((await roleEvents(id)).map(({ changes }) => changes)).toEqual([
      { isActive: { from: true, to: false } },
      { isActive: { from: false, to: true } },
    ]);
  });

  it('настраиваемая роль из одного ресурса открывает ровно его; изменение — со следующего запроса', async () => {
    const role = await createRole(ceo, { grants: [CLIENTS_READ] });
    const { session, api } = await loginWithRole(t, role.id);

    const me = dataOf<{ grants: { permission: string }[] }>(
      await getMe(t.server, session).expect(200),
    );
    await api.get('/clients').expect(200);
    for (const path of [
      '/deals',
      '/projects',
      '/employees',
      '/tasks',
      '/roles',
    ]) {
      await api.get(path).expect(403);
    }
    await ceo
      .patch(`/roles/${role.id}`, {
        version: role.version,
        reason: REASON,
        grants: [],
      })
      .expect(200);

    expect(me.grants.map(({ permission }) => permission).sort()).toEqual([
      'client.minimal.read',
      'client.read',
    ]);
    await api.get('/clients').expect(403);
    expect((await getRole(ceo, role.id)).holders).toBe(1);
  });
});
