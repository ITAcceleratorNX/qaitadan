import { Role } from '../support/roles';
import request from 'supertest';
import { rolesBody } from '../support/accounts';
import { type TestApp, createTestApp } from '../support/app';
import { createUser } from '../support/factories';
import {
  API,
  type AuthSession,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

const ANY_ID = '00000000-0000-4000-8000-000000000000';

describe('Направления роли (e2e, ТЗ №2, №28)', () => {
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

  const rolesOf = async (userId: string) =>
    dataOf<{ roles: unknown }>(
      await request(t.server)
        .get(`${API}/users/${userId}`)
        .set(admin.auth)
        .expect(200),
    ).roles;

  it('меняются отдельно от роли: кто и когда выдал роль, сохраняется', async () => {
    const { QAITADAN, ADWAVE } = t.directions;
    const user = await createUser(t.prisma, {
      roles: [Role.TEAM_LEAD],
      directionIds: [QAITADAN],
    });
    const granted = () =>
      t.prisma.userRole.findMany({ where: { userId: user.id } });
    const before = await granted();

    await putRoles(user.id, {
      roles: [{ roleId: t.roles.TEAM_LEAD, directionIds: [ADWAVE] }],
    }).expect(200);

    expect(await granted()).toEqual(before);
    expect(await rolesOf(user.id)).toEqual([
      { roleId: t.roles.TEAM_LEAD, name: 'Тимлид', directionIds: [ADWAVE] },
    ]);
    const [entry] = await t.prisma.auditLog.findMany({
      where: { entityType: 'User', entityId: user.id },
    });
    expect(entry?.changes).toEqual({
      roles: {
        from: [
          {
            roleId: t.roles.TEAM_LEAD,
            name: 'Тимлид',
            directionIds: [QAITADAN],
          },
        ],
        to: [
          { roleId: t.roles.TEAM_LEAD, name: 'Тимлид', directionIds: [ADWAVE] },
        ],
      },
    });
  });

  it('действуют сразу, со старым токеном', async () => {
    const { QAITADAN, ADWAVE } = t.directions;
    const session = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);
    const directionsOf = async (permission: string) => {
      const me = await request(t.server)
        .get(`${API}/auth/me`)
        .set(session.auth)
        .expect(200);
      const { grants } = dataOf<{
        grants: { permission: string; directionIds: string[] }[];
      }>(me);
      return grants.find((grant) => grant.permission === permission)
        ?.directionIds;
    };
    expect(await directionsOf('workload.read')).toEqual(
      [QAITADAN, ADWAVE].sort(),
    );

    await putRoles(session.user.id, {
      roles: [{ roleId: t.roles.TEAM_LEAD, directionIds: [ADWAVE] }],
    }).expect(200);

    expect(await directionsOf('workload.read')).toEqual([ADWAVE]);
  });

  it.each<[string, Role, object, string]>([
    ['не указаны', Role.TEAM_LEAD, {}, 'ROLE_DIRECTIONS_REQUIRED'],
    [
      'пустой список',
      Role.TEAM_LEAD,
      { directionIds: [] },
      'ROLE_DIRECTIONS_REQUIRED',
    ],
    [
      'null',
      Role.PERFORMER,
      { directionIds: null },
      'ROLE_DIRECTIONS_REQUIRED',
    ],
    [
      'несуществующее',
      Role.PERFORMER,
      { directionIds: [ANY_ID] },
      'DIRECTION_NOT_AVAILABLE',
    ],
  ])(
    'нельзя выдать роль, если направления: %s',
    async (_name, roleCode, directions, code) => {
      const role = { roleId: t.roles[roleCode], ...directions };
      const user = await createUser(t.prisma);
      const before = await rolesOf(user.id);

      const changed = await putRoles(user.id, { roles: [role] }).expect(422);
      const created = await request(t.server)
        .post(`${API}/users`)
        .set(admin.auth)
        .send({
          email: 'no-directions@test.local',
          fullName: 'Без направлений',
          roles: [role],
        })
        .expect(422);

      expect(errorOf(changed).code).toBe(code);
      expect(errorOf(created).code).toBe(code);
      expect(await rolesOf(user.id)).toEqual(before);
      expect(
        await t.prisma.user.count({
          where: { email: 'no-directions@test.local' },
        }),
      ).toBe(0);
    },
  );

  it('роли, которая работает везде, направления не указывают', async () => {
    const ceo = await loginAs(t.server, t.prisma, Role.CEO);
    const user = await createUser(t.prisma, { roles: [Role.FINANCIER] });

    const response = await putRoles(
      user.id,
      {
        roles: [
          { roleId: t.roles.FINANCIER, directionIds: [t.directions.ADWAVE] },
        ],
      },
      ceo,
    ).expect(422);

    expect(errorOf(response).code).toBe('ROLE_DIRECTIONS_NOT_ALLOWED');
  });

  it('направление РОП меняет тот, кто выдаёт эту роль, а не администратор', async () => {
    const ceo = await loginAs(t.server, t.prisma, Role.CEO);
    const { QAITADAN, ADWAVE } = t.directions;
    const user = await createUser(t.prisma, {
      roles: [Role.SALES_HEAD],
      directionIds: [QAITADAN],
    });
    const body = {
      roles: [{ roleId: t.roles.SALES_HEAD, directionIds: [QAITADAN, ADWAVE] }],
    };

    const denied = await putRoles(user.id, body).expect(403);
    expect(errorOf(denied).code).toBe('MANAGEMENT_ACCOUNT_FORBIDDEN');
    await putRoles(user.id, body, ceo).expect(200);
  });

  it('архивное направление остаётся у роли, но заново его не выдать', async () => {
    const ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
    const { QAITADAN, ADWAVE } = t.directions;
    const setActive = (action: 'archive' | 'restore') =>
      request(t.server)
        .post(`${API}/references/directions/${ADWAVE}/${action}`)
        .set(ops.auth)
        .expect(200);
    const holder = await createUser(t.prisma, {
      roles: [Role.TEAM_LEAD],
      directionIds: [ADWAVE],
    });
    const other = await createUser(t.prisma, {
      roles: [Role.TEAM_LEAD],
      directionIds: [QAITADAN],
    });
    await setActive('archive');

    try {
      // Прежнее направление не мешает добавить ещё одно
      await putRoles(holder.id, {
        roles: [
          { roleId: t.roles.TEAM_LEAD, directionIds: [ADWAVE, QAITADAN] },
        ],
      }).expect(200);
      // То же направление для другой роли — новая выдача
      for (const [id, roles] of [
        [holder.id, rolesBody(t, [Role.TEAM_LEAD, Role.PERFORMER], [ADWAVE])],
        [other.id, rolesBody(t, [Role.TEAM_LEAD], [ADWAVE])],
      ] as const) {
        const response = await putRoles(id, { roles }).expect(422);
        expect(errorOf(response).code).toBe('DIRECTION_NOT_AVAILABLE');
      }
    } finally {
      await setActive('restore');
    }
  });
});
