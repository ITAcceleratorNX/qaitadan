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
const OTHER_ID = '00000000-0000-4000-8000-000000000001';

type Held = { roleId: string; directionIds: string[] | null };

describe('Users (e2e)', () => {
  let t: TestApp;
  let admin: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await loginAs(t.server, t.prisma, Role.ADMIN);
  });

  afterAll(async () => {
    await t.close();
  });

  it('администратор создаёт пользователя; пароль придумывает система и показывает один раз', async () => {
    const response = await request(t.server)
      .post(`${API}/users`)
      .set(admin.auth)
      .send({
        email: 'New.Manager@Test.Local',
        fullName: 'Новый менеджер',
        roles: [
          { roleId: t.roles.TEAM_LEAD, directionIds: [t.directions.ADWAVE] },
          { roleId: t.roles.PERFORMER, directionIds: [t.directions.QAITADAN] },
        ],
      })
      .expect(201);

    const { user, oneTimePassword } = dataOf<{
      user: Record<string, unknown>;
      oneTimePassword: string;
    }>(response);
    expect(oneTimePassword).toHaveLength(24);
    expect(user).toMatchObject({
      mustChangePassword: true,
      lastLoginAt: null,
      email: 'new.manager@test.local',
      roles: [
        {
          roleId: t.roles.TEAM_LEAD,
          name: 'Тимлид',
          directionIds: [t.directions.ADWAVE],
        },
        {
          roleId: t.roles.PERFORMER,
          name: 'Исполнитель',
          directionIds: [t.directions.QAITADAN],
        },
      ],
      level: 'STANDARD',
      isActive: true,
    });
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('отклоняет повторный email без учёта регистра с 409', async () => {
    const existing = await createUser(t.prisma);

    await request(t.server)
      .post(`${API}/users`)
      .set(admin.auth)
      .send({
        email: existing.email.toUpperCase(),
        fullName: 'Дубль',
        roles: rolesBody(t, [Role.PERFORMER]),
      })
      .expect(409);
  });

  const putRoles = (id: string, body: object, session = admin) =>
    request(t.server)
      .put(`${API}/users/${id}/roles`)
      .set(session.auth)
      .send(body);

  it('заменяет набор ролей и запоминает, кто выдал новые', async () => {
    const user = await createUser(t.prisma, {
      roles: [Role.OPERATIONS_MARKETER, Role.PERFORMER],
    });
    const withCode = { role: { select: { code: true } } } as const;
    const kept = await t.prisma.userRole.findFirstOrThrow({
      where: { userId: user.id, role: { code: Role.PERFORMER } },
      include: withCode,
    });

    const response = await putRoles(user.id, {
      roles: rolesBody(t, [Role.PERFORMER, Role.TEAM_LEAD]),
    }).expect(200);

    expect(dataOf<unknown>(response)).toMatchObject({
      user: {
        roles: [{ roleId: t.roles.TEAM_LEAD }, { roleId: t.roles.PERFORMER }],
      },
      oneTimePassword: null,
    });
    expect(
      await t.prisma.userRole.findMany({
        where: { userId: user.id },
        include: withCode,
        orderBy: { role: { sortOrder: 'asc' } },
      }),
    ).toEqual([
      expect.objectContaining({
        role: { code: Role.TEAM_LEAD },
        grantedById: admin.user.id,
      }),
      kept,
    ]);
  });

  it('новые права действуют сразу, со старым токеном', async () => {
    const ceo = await loginAs(t.server, t.prisma, Role.CEO);
    const session = await loginAs(t.server, t.prisma, Role.FINANCIER);
    const listInvoices = () =>
      request(t.server).get(`${API}/finance/invoices`).set(session.auth);
    await listInvoices().expect(200);

    await putRoles(
      session.user.id,
      { roles: rolesBody(t, [Role.PERFORMER]) },
      ceo,
    ).expect(200);

    await listInvoices().expect(403);
  });

  it('нельзя менять собственные роли: администратор не выдаст себе доступ к деньгам', async () => {
    const response = await putRoles(admin.user.id, {
      roles: rolesBody(t, [Role.ADMIN, Role.CEO]),
    }).expect(422);

    expect(errorOf(response).code).toBe('OWN_ROLES_CHANGE_FORBIDDEN');
    expect(
      await t.prisma.userRole.findMany({
        where: { userId: admin.user.id },
        select: { role: { select: { code: true } } },
      }),
    ).toEqual([{ role: { code: Role.ADMIN } }]);
  });

  it.each([
    ['пустой список', { roles: [] }],
    [
      'повтор роли',
      {
        roles: [
          { roleId: ANY_ID, directionIds: [ANY_ID] },
          { roleId: ANY_ID, directionIds: [OTHER_ID] },
        ],
      },
    ],
    ['id роли не UUID', { roles: [{ roleId: 'PERFORMER' }] }],
    ['роль строкой', { roles: [ANY_ID] }],
    ['null вместо роли', { roles: [null] }],
    ['лишнее поле', { roles: [{ roleId: ANY_ID, level: 'STANDARD' }] }],
    [
      'направление не UUID',
      { roles: [{ roleId: ANY_ID, directionIds: ['ADWAVE'] }] },
    ],
    [
      'направление дважды',
      { roles: [{ roleId: ANY_ID, directionIds: [ANY_ID, ANY_ID] }] },
    ],
    [
      'направления не списком',
      { roles: [{ roleId: ANY_ID, directionIds: ANY_ID }] },
    ],
    ['null', { roles: null }],
    ['код роли вместо id', { roles: [{ role: 'PERFORMER' }] }],
  ])('отклоняет некорректные роли: %s', async (_name, body) => {
    const user = await createUser(t.prisma);

    const response = await putRoles(user.id, body).expect(400);

    expect(errorOf(response).code).toBe('VALIDATION_FAILED');
  });

  it('роли нет в базе — понятная ошибка, роли пользователя не меняются', async () => {
    const user = await createUser(t.prisma);

    const response = await putRoles(user.id, {
      roles: [{ roleId: ANY_ID }],
    }).expect(422);

    expect(errorOf(response)).toMatchObject({
      code: 'ROLE_NOT_FOUND',
      details: { roleId: ANY_ID },
    });
    expect(await t.prisma.userRole.count({ where: { userId: user.id } })).toBe(
      1,
    );
  });

  it('возвращает 404 при смене ролей несуществующего пользователя', async () => {
    await putRoles('00000000-0000-0000-0000-000000000000', {
      roles: rolesBody(t, [Role.PERFORMER]),
    }).expect(404);
  });

  it('параллельные изменения ролей не смешиваются и оставляют полный журнал', async () => {
    const user = await createUser(t.prisma, {
      roles: [Role.TEAM_LEAD, Role.PERFORMER],
    });
    // Все наборы разные: каждое изменение должно попасть в журнал
    const variants = [
      [Role.TEAM_LEAD],
      [Role.PERFORMER],
      [Role.OPERATIONS_MARKETER],
      [Role.OPERATIONS_MARKETER, Role.PERFORMER],
    ];

    const responses = await Promise.all(
      variants.map((roles) =>
        putRoles(user.id, { roles: rolesBody(t, roles) }),
      ),
    );

    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const entries = await t.prisma.auditLog.findMany({
      where: { entityType: 'User', entityId: user.id },
      orderBy: { id: 'asc' },
    });
    const steps = entries.map(
      (entry) =>
        (entry.changes as unknown as { roles: { from: Held[]; to: Held[] } })
          .roles,
    );
    expect(steps).toHaveLength(4);
    // «Стало» каждой записи — «было» следующей, а последняя совпадает с базой
    expect(steps.map((step) => step.from)).toEqual([
      expect.anything(),
      ...steps.slice(0, -1).map((step) => step.to),
    ]);
    expect(
      steps[0]?.from.map(({ roleId, directionIds }) => ({
        roleId,
        directionIds,
      })),
    ).toEqual(
      rolesBody(
        t,
        [Role.TEAM_LEAD, Role.PERFORMER],
        Object.values(t.directions).sort(),
      ),
    );
    const current = await request(t.server)
      .get(`${API}/users/${user.id}`)
      .set(admin.auth)
      .expect(200);
    expect(dataOf<{ roles: unknown }>(current).roles).toEqual(steps.at(-1)?.to);
  });

  it('старый PATCH /users/:id/role удалён', async () => {
    await request(t.server)
      .patch(`${API}/users/${admin.user.id}/role`)
      .set(admin.auth)
      .send({ role: Role.PERFORMER })
      .expect(404);
  });

  it('раздел «Пользователи» открыт только администратору, CEO и опер. директору', async () => {
    const managers: readonly Role[] = [
      Role.ADMIN,
      Role.CEO,
      Role.OPERATIONS_DIRECTOR,
    ];
    for (const role of managers) {
      const manager = await loginAs(t.server, t.prisma, role);
      await request(t.server).get(`${API}/users`).set(manager.auth).expect(200);
    }

    const target = await createUser(t.prisma);
    const others = await loginAs(
      t.server,
      t.prisma,
      ...Object.values(Role).filter((role) => !managers.includes(role)),
    );

    await request(t.server).get(`${API}/users`).set(others.auth).expect(403);
    await request(t.server)
      .post(`${API}/users`)
      .set(others.auth)
      .send({
        email: 'x@test.local',
        fullName: 'X',
        roles: rolesBody(t, [Role.ADMIN]),
      })
      .expect(403);
    await putRoles(
      target.id,
      { roles: rolesBody(t, [Role.ADMIN]) },
      others,
    ).expect(403);
  });

  it('список исполнителей для назначения доступен операционному директору', async () => {
    const ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);

    const response = await request(t.server)
      .get(`${API}/users/assignees`)
      .set(ops.auth)
      .expect(200);

    const { items } = dataOf<{
      items: { id: string; roles: { id: string; name: string }[] }[];
    }>(response);
    expect(items.find(({ id }) => id === ops.user.id)?.roles).toEqual([
      { id: t.roles.OPERATIONS_DIRECTOR, name: 'Операционный директор' },
    ]);
  });

  it('возвращает 404 для несуществующего пользователя', async () => {
    await request(t.server)
      .get(`${API}/users/00000000-0000-0000-0000-000000000000`)
      .set(admin.auth)
      .expect(404);
  });
});
