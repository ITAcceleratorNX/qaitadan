import type { Prisma } from '@prisma/client';
import { putRoles, rolesBody } from '../support/accounts';
import { type TestApp, createTestApp } from '../support/app';
import { createUser } from '../support/factories';
import {
  type ApiClient,
  type AuthSession,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';
import { raceAfter } from '../support/locks';
import {
  CLIENTS_READ,
  CLIENTS_WRITE,
  REASON,
  createRole,
  roleIdOf,
} from '../support/role-settings';
import { Role } from '../support/roles';

/**
 * Гонки «изменение роли ↔ её выдача» (§5.5 плана ролей). Каждая воспроизводится всегда:
 * одна сторона держит блокировку, другая ждёт её. Тесты меняют роли по умолчанию в своей
 * базе, поэтому каждый берёт свою роль.
 */
describe('Роли: одновременные изменения (e2e)', () => {
  let t: TestApp;
  let admin: AuthSession;
  let ceo: AuthSession;
  let ceoApi: ApiClient;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await loginAs(t.server, t.prisma, Role.ADMIN);
    ceo = await loginAs(t.server, t.prisma, Role.CEO);
    ceoApi = clientFor(t.server, ceo);
  });

  afterAll(async () => {
    await t.close();
  });

  /** Изменение роли в процессе: строка роли заблокирована, уровень уже повышен. */
  const raiseLevel = (code: Role) => async (tx: Prisma.TransactionClient) => {
    const id = await roleIdOf(t, code);
    await tx.role.update({
      where: { id },
      data: { version: { increment: 1 } },
    });
    await tx.roleGrant.create({ data: { roleId: id, ...CLIENTS_WRITE } });
  };

  const rolesOf = async (userId: string) =>
    (
      await t.prisma.userRole.findMany({
        where: { userId },
        select: { role: { select: { code: true } } },
      })
    ).map(({ role }) => role.code);

  it('выдача ждёт повышения уровня роли и проверяет права по новому уровню', async () => {
    const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });

    const response = await raceAfter(t.prisma, raiseLevel(Role.TEAM_LEAD), () =>
      putRoles(t, user.id, [Role.TEAM_LEAD], admin),
    );

    expect(response.status).toBe(403);
    expect(errorOf(response).code).toBe('MANAGEMENT_ACCOUNT_FORBIDDEN');
    expect(await rolesOf(user.id)).toEqual([Role.PERFORMER]);
  });

  it('уровень повысился, пока считался пароль: 409, без выдачи; повтор сбрасывает пароль', async () => {
    const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });
    const grant = () =>
      putRoles(t, user.id, [Role.PERFORMER, Role.OPERATIONS_MARKETER], ceo);

    const raced = await raceAfter(
      t.prisma,
      raiseLevel(Role.OPERATIONS_MARKETER),
      grant,
    );
    const unchanged = await t.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    const retried = await grant().expect(200);

    expect(raced.status).toBe(409);
    expect(errorOf(raced).code).toBe('CONCURRENT_MODIFICATION');
    expect(unchanged.passwordHash).toBe(user.passwordHash);
    expect(
      dataOf<{ oneTimePassword: string | null }>(retried).oneTimePassword,
    ).toEqual(expect.any(String));
  });

  it('создание пользователя ждёт повышения уровня роли', async () => {
    const email = 'raced-create@test.local';

    const response = await raceAfter(t.prisma, raiseLevel(Role.PERFORMER), () =>
      clientFor(t.server, admin).post('/users', {
        email,
        fullName: 'Новый сотрудник',
        roles: rolesBody(t, [Role.PERFORMER]),
      }),
    );

    expect(response.status).toBe(403);
    expect(errorOf(response).code).toBe('MANAGEMENT_ACCOUNT_FORBIDDEN');
    expect(await t.prisma.user.count({ where: { email } })).toBe(0);
  });

  it('выдача ждёт архива роли: выдать архивную нельзя', async () => {
    const id = await roleIdOf(t, Role.FINANCIER);
    const user = await createUser(t.prisma, { roles: [Role.ACCOUNTANT] });

    const response = await raceAfter(
      t.prisma,
      (tx) => tx.role.update({ where: { id }, data: { isActive: false } }),
      () => putRoles(t, user.id, [Role.ACCOUNTANT, Role.FINANCIER], ceo),
    );

    expect(response.status).toBe(422);
    expect(errorOf(response).code).toBe('ROLE_ARCHIVED');
    expect(await rolesOf(user.id)).toEqual([Role.ACCOUNTANT]);
  });

  it('изменение роли ждёт нового держателя и не повышает уровень мимо него', async () => {
    const role = await createRole(ceoApi, { grants: [CLIENTS_READ] });
    const user = await createUser(t.prisma, { roles: [] });

    // Любая вставка в user_roles, даже без блокировки выдачи: её ждёт FOR UPDATE роли
    const response = await raceAfter(
      t.prisma,
      (tx) =>
        tx.userRole.create({ data: { userId: user.id, roleId: role.id } }),
      () =>
        ceoApi.patch(`/roles/${role.id}`, {
          version: role.version,
          reason: REASON,
          grants: [CLIENTS_WRITE],
        }),
    );

    expect(response.status).toBe(422);
    expect(errorOf(response).code).toBe('ROLE_LEVEL_RAISE_HAS_HOLDERS');
  });
});
