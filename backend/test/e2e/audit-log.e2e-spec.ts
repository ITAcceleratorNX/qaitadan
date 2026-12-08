import { Role } from '../support/roles';
import { CLIENTS_READ, REASON, roleBody } from '../support/role-settings';
import { putRoles } from '../support/accounts';
import { type TestApp, createTestApp } from '../support/app';
import { createEmployee, createUser } from '../support/factories';
import {
  type ApiClient,
  type AuthSession,
  clientFor,
  dataOf,
  loginAs,
  postLogin,
} from '../support/http';

interface EventView {
  id: string;
  action: string;
  entityType: string;
  actor: { id: string; fullName: string | null } | null;
  user?: { id: string; fullName: string | null } | null;
  role?: { id: string; name: string | null } | null;
  changes: object | null;
  reason?: string | null;
}

interface EventPage {
  items: EventView[];
  meta: { limit: number; nextAfter: string | null };
}

describe('Журнал доступов и история изменений (e2e)', () => {
  let t: TestApp;
  let admin: AuthSession;
  let adminClient: ApiClient;
  let ops: ApiClient;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await loginAs(t.server, t.prisma, Role.ADMIN);
    adminClient = clientFor(t.server, admin);
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
  });

  afterAll(async () => {
    await t.close();
  });

  const read = async (path: string, client = adminClient) =>
    dataOf<EventPage>(await client.get(path).expect(200));

  it('журнал доступов видят администратор, CEO и опер. директор, общий — CEO и опер. директор', async () => {
    const history = '/audit?entityType=Employee&entityId=1';
    const opened: Record<string, Role[]> = { '/access-log': [], [history]: [] };
    for (const role of Object.values(Role)) {
      const client = clientFor(
        t.server,
        await loginAs(t.server, t.prisma, role),
      );
      for (const [path, roles] of Object.entries(opened)) {
        const { status } = await client.get(path);
        expect([200, 403]).toContain(status);
        if (status === 200) roles.push(role);
      }
    }

    expect(opened['/access-log']?.sort()).toEqual([
      'ADMIN',
      'CEO',
      'OPERATIONS_DIRECTOR',
    ]);
    expect(opened[history]?.sort()).toEqual(['CEO', 'OPERATIONS_DIRECTOR']);
  });

  it('показывает, кто и чью учётную запись изменил: роли, вход, карточку сотрудника', async () => {
    const user = await createUser(t.prisma, { fullName: 'Мадина Ахметова' });
    await putRoles(t, user.id, [Role.TEAM_LEAD], admin).expect(200);
    await postLogin(t.server, user.email, 'неверный пароль').expect(401);
    const employee = await createEmployee(t.prisma);
    await ops
      .put(`/employees/${employee.id}/account`, {
        userId: user.id,
        version: 1,
      })
      .expect(200);

    const { items } = await read(`/access-log?userId=${user.id}`);

    expect(items).toEqual([
      expect.objectContaining({
        action: 'UPDATE',
        changes: { employeeId: { from: null, to: employee.id } },
        actor: expect.objectContaining({
          fullName: expect.any(String) as string,
        }) as unknown,
      }),
      expect.objectContaining({ action: 'LOGIN_FAILED', actor: null }),
      expect.objectContaining({
        action: 'UPDATE',
        user: { id: user.id, fullName: 'Мадина Ахметова' },
        actor: { id: admin.user.id, fullName: admin.user.fullName },
        changes: { roles: expect.anything() as unknown },
      }),
    ]);
  });

  it('в журнале доступов нет финансовых и других событий', async () => {
    const employee = await createEmployee(t.prisma, {
      isProjectPerformer: false,
    });
    await ops
      .post(`/employees/${employee.id}/payment-terms`, {
        scheme: 'FIXED',
        fixedAmount: '123456.78',
        reason: 'Согласованы условия оплаты',
        validFrom: '2026-01-01',
      })
      .expect(201);
    await ops
      .patch(`/employees/${employee.id}`, { notes: 'Секрет', version: 1 })
      .expect(200);

    const { items } = await read('/access-log?limit=100');

    expect(
      items.every(({ entityType }) => ['User', 'Role'].includes(entityType)),
    ).toBe(true);
    expect(JSON.stringify(items)).not.toMatch(/123456\.78|Секрет/);
  });

  it('изменения ролей — в журнале доступов с основанием, но не в событиях пользователя', async () => {
    const ceo = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.CEO),
    );
    const role = dataOf<{ id: string; version: number }>(
      await ceo
        .post('/roles', roleBody({ grants: [CLIENTS_READ] }))
        .expect(201),
    );
    await ceo
      .patch(`/roles/${role.id}`, {
        version: role.version,
        reason: REASON,
        name: 'Переименованная роль',
      })
      .expect(200);
    const user = await createUser(t.prisma);

    const { items } = await read('/access-log?limit=100');
    const ofUser = await read(`/access-log?userId=${user.id}`);

    expect(items.filter((event) => event.role?.id === role.id)).toEqual([
      expect.objectContaining({
        action: 'UPDATE',
        entityType: 'Role',
        user: null,
        role: { id: role.id, name: 'Переименованная роль' },
        reason: REASON,
        changes: {
          name: expect.objectContaining({
            to: 'Переименованная роль',
          }) as unknown,
        },
      }),
      expect.objectContaining({ action: 'CREATE', reason: REASON }),
    ]);
    expect(ofUser.items.map(({ entityType }) => entityType)).not.toContain(
      'Role',
    );
  });

  it('читается частями без пропусков и повторов, даже если появились новые события', async () => {
    const user = await createUser(t.prisma);
    for (let i = 0; i < 3; i += 1) {
      await postLogin(t.server, user.email, 'неверный пароль');
    }
    const path = `/access-log?userId=${user.id}&limit=2`;

    const first = await read(path);
    await putRoles(t, user.id, [Role.TEAM_LEAD], admin).expect(200);
    const second = await read(`${path}&after=${first.meta.nextAfter ?? ''}`);

    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(1);
    expect(second.meta).toEqual({ limit: 2, nextAfter: null });
    const ids = [...first.items, ...second.items].map(({ id }) => Number(id));
    expect(new Set(ids).size).toBe(3);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
  });

  it('ровно полная страница — последняя, если дальше ничего нет', async () => {
    const user = await createUser(t.prisma);
    await postLogin(t.server, user.email, 'неверный пароль');

    const { items, meta } = await read(`/access-log?userId=${user.id}&limit=1`);

    expect(items).toHaveLength(1);
    expect(meta.nextAfter).toBeNull();
  });

  it('история записи — по её типу и id, с прежними и новыми значениями', async () => {
    const employee = await createEmployee(t.prisma, {
      position: 'Дизайнер',
      isProjectPerformer: false,
    });
    const other = await createEmployee(t.prisma, { isProjectPerformer: false });
    for (const { id } of [employee, other]) {
      await ops
        .patch(`/employees/${id}`, { position: 'SMM', version: 1 })
        .expect(200);
    }

    const { items } = await read(
      `/audit?entityType=Employee&entityId=${employee.id}`,
      ops,
    );

    expect(items.map(({ changes }) => changes)).toEqual([
      { position: { from: 'Дизайнер', to: 'SMM' } },
    ]);
  });

  it('неверные параметры — 400', async () => {
    for (const query of [
      'after=abc',
      'after=-1',
      'after=99999999999999999999',
      'limit=0',
      'limit=101',
      'userId=1',
      'entityType=Employee',
    ]) {
      await adminClient.get(`/access-log?${query}`).expect(400);
    }
    await ops.get('/audit').expect(400);
    await ops.get('/audit?entityType=Employee').expect(400);
  });
});
