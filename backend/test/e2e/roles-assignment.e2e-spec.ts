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
  createRole,
  getRole,
  grantDirectly,
} from '../support/role-settings';
import { Role } from '../support/roles';

interface UserBody {
  user: {
    roles: { roleId: string; name: string; directionIds: string[] | null }[];
    level: string;
  };
  oneTimePassword: string | null;
}

/** Выдача ролей по id (PR-R4): настраиваемые роли, режимы направлений, уровни. */
describe('Выдача ролей по id (e2e)', () => {
  let t: TestApp;
  let ceo: ApiClient;
  let admin: ApiClient;

  beforeAll(async () => {
    t = await createTestApp();
    const as = async (role: Role) =>
      clientFor(t.server, await loginAs(t.server, t.prisma, role));
    ceo = await as(Role.CEO);
    admin = await as(Role.ADMIN);
  });

  afterAll(async () => {
    await t.close();
  });

  const grant = (api: ApiClient, userId: string, roles: object[]) =>
    api.put(`/users/${userId}/roles`, { roles });

  it('администратор выдаёт настраиваемую роль уровня STANDARD; она сразу даёт права', async () => {
    const role = await createRole(ceo, { grants: [CLIENTS_READ] });
    const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });

    const body = dataOf<UserBody>(
      await grant(admin, user.id, [{ roleId: role.id }]).expect(200),
    );

    expect(body.user.roles).toEqual([
      { roleId: role.id, name: role.name, directionIds: null },
    ]);
    expect(body.oneTimePassword).toBeNull();
    expect((await getRole(ceo, role.id)).holders).toBe(1);
  });

  it('роль уровня MANAGEMENT выдают CEO и опер. директор, пароль сбрасывается', async () => {
    const role = await createRole(ceo, { grants: [CLIENTS_WRITE] });
    const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });
    const roles = [{ roleId: role.id }];

    const denied = await grant(admin, user.id, roles).expect(403);
    const granted = dataOf<UserBody>(
      await grant(ceo, user.id, roles).expect(200),
    );

    expect(errorOf(denied).code).toBe('MANAGEMENT_ACCOUNT_FORBIDDEN');
    expect(granted.user.level).toBe('MANAGEMENT');
    expect(granted.oneTimePassword).toEqual(expect.any(String));
  });

  it('FIXED: направления задаёт роль, при выдаче их не указывают', async () => {
    const { ADWAVE } = t.directions;
    const role = await createRole(ceo, {
      directionMode: 'FIXED',
      directionIds: [ADWAVE],
      grants: [{ resource: 'team', level: 'READ', scope: 'ALL' }],
    });
    const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });

    const refused = await grant(admin, user.id, [
      { roleId: role.id, directionIds: [ADWAVE] },
    ]).expect(422);
    const granted = dataOf<UserBody>(
      await grant(admin, user.id, [{ roleId: role.id }]).expect(200),
    );

    expect(errorOf(refused).code).toBe('ROLE_DIRECTIONS_NOT_ALLOWED');
    expect(granted.user.roles).toEqual([
      { roleId: role.id, name: role.name, directionIds: [ADWAVE] },
    ]);
  });

  it('FIXED: права действуют только в направлениях роли', async () => {
    const { ADWAVE } = t.directions;
    const role = await createRole(ceo, {
      directionMode: 'FIXED',
      directionIds: [ADWAVE],
      grants: [{ resource: 'team', level: 'READ', scope: 'ALL' }],
    });
    const session = await loginAs(t.server, t.prisma);
    await grant(admin, session.user.id, [{ roleId: role.id }]).expect(200);

    const me = dataOf<{
      grants: { permission: string; directionIds: string[] | null }[];
    }>(await getMe(t.server, session).expect(200));

    expect(me.grants).toEqual([
      { permission: 'team.read', scope: 'ALL', directionIds: [ADWAVE] },
    ]);
  });

  it('ON_ASSIGNMENT: без направлений роль не выдать', async () => {
    const role = await createRole(ceo, {
      directionMode: 'ON_ASSIGNMENT',
      grants: [CLIENTS_READ],
    });
    const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });

    const refused = await grant(admin, user.id, [{ roleId: role.id }]).expect(
      422,
    );
    await grant(admin, user.id, [
      { roleId: role.id, directionIds: [t.directions.QAITADAN] },
    ]).expect(200);

    expect(errorOf(refused).code).toBe('ROLE_DIRECTIONS_REQUIRED');
  });

  it('архивную роль выдать нельзя, а держатель её сохраняет при смене других ролей', async () => {
    const role = await createRole(ceo, { grants: [CLIENTS_READ] });
    const holder = await createUser(t.prisma, { roles: [Role.PERFORMER] });
    const other = await createUser(t.prisma, { roles: [Role.PERFORMER] });
    await grant(admin, holder.id, [
      { roleId: role.id },
      { roleId: t.roles.PERFORMER, directionIds: [t.directions.QAITADAN] },
    ]).expect(200);
    await ceo.post(`/roles/${role.id}/archive`, { reason: REASON }).expect(200);

    const refused = await grant(admin, other.id, [{ roleId: role.id }]).expect(
      422,
    );
    const kept = dataOf<UserBody>(
      await grant(admin, holder.id, [{ roleId: role.id }]).expect(200),
    );

    expect(errorOf(refused).code).toBe('ROLE_ARCHIVED');
    expect(kept.user.roles.map(({ roleId }) => roleId)).toEqual([role.id]);
  });

  it('GET /users?roleId= — только держатели роли, включая отключённых', async () => {
    const role = await createRole(ceo, { grants: [CLIENTS_READ] });
    const holder = await createUser(t.prisma, { roles: [Role.PERFORMER] });
    const disabled = await createUser(t.prisma, {
      roles: [Role.PERFORMER],
      isActive: false,
    });
    const other = await createUser(t.prisma, { roles: [Role.PERFORMER] });
    await grantDirectly(t, holder.id, role.id);
    await grantDirectly(t, disabled.id, role.id);

    const holders = dataOf<{ id: string }[]>(
      await admin.get(`/users?roleId=${role.id}`).expect(200),
    );
    await admin.get('/users?roleId=PERFORMER').expect(400);

    expect(holders.map(({ id }) => id).sort()).toEqual(
      [holder.id, disabled.id].sort(),
    );
    expect(holders.map(({ id }) => id)).not.toContain(other.id);
  });

  it('системную роль через API не выдать', async () => {
    const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });

    const response = await grant(ceo, user.id, [
      { roleId: t.roles.ADMIN },
    ]).expect(403);

    expect(errorOf(response).code).toBe('SERVER_ACCOUNT_FORBIDDEN');
  });
});
