import { AuditAction, SessionRevokeReason } from '@prisma/client';
import { Role } from '../support/roles';
import { ServerAccounts } from '../../src/access/users/server-accounts.service';
import type { AccountCommand } from '../../src/cli/account-command';
import { executeAccountCommand } from '../../src/cli/run-account-command';
import { verifyPassword } from '../../src/platform/security/password';
import { postAs, putRoles } from '../support/accounts';
import { type TestApp, createTestApp } from '../support/app';
import { TEST_PASSWORD, createUser } from '../support/factories';
import { getMe, loginAs, postLogin, postRefresh } from '../support/http';

const REASON = 'Приказ №12, согласовал CEO';

describe('Команды на сервере: create-user и manage-user (ТЗ №2, №27)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  const run = (command: AccountCommand) =>
    executeAccountCommand(t.app.get(ServerAccounts), command);

  const create = (role: Role, email: string) =>
    run({
      action: 'create',
      role,
      email,
      name: 'Новый Руководитель',
      reason: REASON,
    });

  const findUser = (email: string) =>
    t.prisma.user.findUniqueOrThrow({
      where: { email },
      include: { roles: { include: { role: { select: { code: true } } } } },
    });

  const auditOf = (entityId: string) =>
    t.prisma.auditLog.findMany({
      where: { entityType: 'User', entityId },
      orderBy: { id: 'asc' },
    });

  function passwordFrom(lines: string[]): string {
    const line = lines.find((text) => text.startsWith('One-time password: '));
    if (!line) throw new Error('The command printed no password');
    return line.replace('One-time password: ', '');
  }

  it.each([Role.ADMIN, Role.CEO, Role.OPERATIONS_DIRECTOR])(
    'создаёт %s с одноразовым паролем на 72 часа; в журнале — основание без пароля',
    async (role) => {
      const email = `${role.toLowerCase()}@agency.kz`;

      const password = passwordFrom(await create(role, ` ${email} `));

      const user = await findUser(email);
      const hoursLeft =
        ((user.temporaryPasswordExpiresAt?.getTime() ?? 0) - Date.now()) /
        3_600_000;
      expect(hoursLeft).toBeGreaterThan(71);
      expect(hoursLeft).toBeLessThanOrEqual(72);
      expect(user.roles).toEqual([
        expect.objectContaining({ role: { code: role }, grantedById: null }),
      ]);
      expect(password).toHaveLength(24);
      expect(await verifyPassword(password, user.passwordHash)).toBe(true);
      const entries = await auditOf(user.id);
      expect(entries).toEqual([
        expect.objectContaining({
          action: AuditAction.CREATE,
          actorUserId: null,
          reason: REASON,
        }),
      ]);
      const changes = JSON.stringify(entries[0]?.changes);
      expect(changes).toContain(t.roles[role]);
      expect(changes).not.toContain(password);
      expect(changes).not.toContain('passwordHash');
    },
  );

  it('не меняет существующего пользователя, даже если регистр email другой', async () => {
    const existing = await createUser(t.prisma, { email: 'taken@agency.kz' });

    await expect(create(Role.CEO, 'Taken@AGENCY.kz')).rejects.toThrow(
      /already exists/,
    );

    expect(
      await t.prisma.user.findUniqueOrThrow({ where: { id: existing.id } }),
    ).toEqual(existing);
  });

  it.each([
    [Role.FINANCIER, 'ACCOUNT_MANAGED_IN_APP'],
    [Role.PERFORMER, 'ACCOUNT_MANAGED_IN_APP'],
    [Role.SALES, 'ROLE_ARCHIVED'],
    [Role.LAWYER, 'ROLE_ARCHIVED'],
  ])('не создаёт %s', async (role, code) => {
    const before = await t.prisma.user.count();

    await expect(create(role, 'other@agency.kz')).rejects.toMatchObject({
      code,
    });

    expect(await t.prisma.user.count()).toBe(before);
  });

  it('не трогает учётные записи, которыми управляют в интерфейсе', async () => {
    for (const roles of [
      [Role.PERFORMER],
      [Role.ACCOUNTANT],
      [Role.SALES],
      [],
    ]) {
      const { id, email } = await createUser(t.prisma, { roles });
      const target = { email, reason: REASON };

      for (const command of [
        { action: 'reset-password', ...target },
        { action: 'deactivate', ...target },
        { action: 'activate', ...target },
        {
          action: 'grant-role',
          role: Role.TEAM_LEAD,
          directions: ['ADWAVE'],
          ...target,
        },
        { action: 'revoke-role', role: Role.ACCOUNTANT, ...target },
      ] satisfies AccountCommand[]) {
        await expect(run(command)).rejects.toMatchObject({
          code: 'ACCOUNT_MANAGED_IN_APP',
        });
      }
      expect(await auditOf(id)).toEqual([]);
    }
  });

  it.each([
    ['исполнителю: пароль мог знать администратор', Role.PERFORMER],
    ['бухгалтеру: пароль могли знать CEO и опер. директор', Role.ACCOUNTANT],
  ])(
    'серверная роль сбрасывает пароль и сессии (%s)',
    async (_name, current) => {
      const session = await loginAs(t.server, t.prisma, current);
      const { id, email } = session.user;

      const lines = await run({
        action: 'grant-role',
        role: Role.CEO,
        directions: [],
        email: email.toUpperCase(),
        reason: REASON,
      });

      await getMe(t.server, session).expect(401);
      await postRefresh(t.server, session.cookie).expect(401);
      await postLogin(t.server, email, TEST_PASSWORD).expect(401);
      await postLogin(t.server, email, passwordFrom(lines)).expect(200);
      expect(
        (await findUser(email)).roles.map(({ role }) => role.code),
      ).toEqual(expect.arrayContaining([Role.CEO, current]));
      expect(
        await t.prisma.authSession.count({
          where: {
            userId: id,
            revokedReason: SessionRevokeReason.PRIVILEGED_ROLE_GRANTED,
          },
        }),
      ).toBe(1);
      const entries = (await auditOf(id)).filter((entry) => entry.reason);
      expect(entries.map((entry) => [entry.action, entry.reason])).toEqual([
        [AuditAction.PASSWORD_RESET, REASON],
        [AuditAction.UPDATE, REASON],
      ]);
    },
  );

  it('вторая серверная роль пароль не сбрасывает, повторная выдача ничего не меняет', async () => {
    const session = await loginAs(t.server, t.prisma, Role.ADMIN);
    const { id, email } = session.user;
    const grant = () =>
      run({
        action: 'grant-role',
        role: Role.CEO,
        directions: [],
        email,
        reason: REASON,
      });

    expect((await grant()).join('\n')).not.toContain('One-time password');
    expect(await grant()).toContain('Roles:  Администратор, CEO');

    await getMe(t.server, session).expect(200);
    const updates = (await auditOf(id)).filter(
      (entry) => entry.action === AuditAction.UPDATE,
    );
    expect(updates).toHaveLength(1);
  });

  it('снятая роль перестаёт действовать сразу, дальше учётной записью управляют в интерфейсе', async () => {
    const session = await loginAs(t.server, t.prisma, Role.ADMIN);
    const { id, email } = session.user;
    const other = await loginAs(t.server, t.prisma, Role.ADMIN);
    await postAs(t, `/users/${id}/deactivate`, other).expect(403);

    const lines = await run({
      action: 'revoke-role',
      role: Role.ADMIN,
      email,
      reason: REASON,
    });

    expect(lines).toContain('Roles:  none');
    await putRoles(t, other.user.id, [Role.PERFORMER], session).expect(403);
    await putRoles(t, id, [Role.PERFORMER], other).expect(200);
  });

  it('у учётной записи серверного уровня снимает и закрытую роль', async () => {
    const user = await createUser(t.prisma, { roles: [Role.CEO, Role.LAWYER] });

    const lines = await run({
      action: 'revoke-role',
      role: Role.LAWYER,
      email: user.email,
      reason: REASON,
    });

    expect(lines).toContain('Roles:  CEO');
    await expect(
      run({
        action: 'grant-role',
        role: Role.LAWYER,
        directions: [],
        email: user.email,
        reason: REASON,
      }),
    ).rejects.toMatchObject({ code: 'ROLE_ARCHIVED' });
  });

  it('срочно отключает и включает CEO, сбрасывает пароль; основание есть в каждой записи', async () => {
    const session = await loginAs(t.server, t.prisma, Role.CEO);
    const { id, email } = session.user;
    const target = { email, reason: REASON };

    const off = await run({ action: 'deactivate', ...target });

    expect(off).toContain('Status: deactivated');
    await getMe(t.server, session).expect(401);
    await postLogin(t.server, email, TEST_PASSWORD).expect(401);

    await run({ action: 'activate', ...target });
    const reset = await run({ action: 'reset-password', ...target });

    await postLogin(t.server, email, TEST_PASSWORD).expect(401);
    await postLogin(t.server, email, passwordFrom(reset)).expect(200);
    const entries = (await auditOf(id)).filter(
      (entry) =>
        entry.action === AuditAction.UPDATE ||
        entry.action === AuditAction.PASSWORD_RESET,
    );
    expect(entries.map((entry) => [entry.action, entry.reason])).toEqual([
      [AuditAction.UPDATE, REASON],
      [AuditAction.UPDATE, REASON],
      [AuditAction.PASSWORD_RESET, REASON],
    ]);
  });

  describe('направления роли', () => {
    const grant = (email: string, role: Role, directions: string[]) =>
      run({ action: 'grant-role', role, directions, email, reason: REASON });

    it('выдаются вместе с ролью, повторная выдача заменяет их', async () => {
      const { id, email } = await createUser(t.prisma, { roles: [Role.CEO] });

      expect(await grant(email, Role.TEAM_LEAD, ['ADWAVE'])).toContain(
        'Roles:  CEO, Тимлид (ADWAVE)',
      );
      expect(
        await grant(email, Role.TEAM_LEAD, ['ADWAVE', 'QAITADAN']),
      ).toContain('Roles:  CEO, Тимлид (QAITADAN, ADWAVE)');

      const entries = await auditOf(id);
      expect(entries.map((entry) => entry.reason)).toEqual([REASON, REASON]);
      expect(JSON.stringify(entries[1]?.changes)).toContain(
        t.directions.QAITADAN,
      );
    });

    it.each<[string, Role, string[], string]>([
      ['не указаны', Role.TEAM_LEAD, [], 'ROLE_DIRECTIONS_REQUIRED'],
      ['лишние', Role.ADMIN, ['ADWAVE'], 'ROLE_DIRECTIONS_NOT_ALLOWED'],
      [
        'неизвестные',
        Role.TEAM_LEAD,
        ['ADWAVE', 'NOPE'],
        'Directions not found: NOPE',
      ],
    ])('%s — роль не выдаётся', async (_name, role, directions, message) => {
      const { id, email } = await createUser(t.prisma, { roles: [Role.CEO] });

      await expect(grant(email, role, directions)).rejects.toThrow(message);

      expect((await findUser(email)).roles).toHaveLength(1);
      expect(await auditOf(id)).toEqual([]);
    });
  });

  it('сообщает, если пользователя нет', async () => {
    await expect(
      run({ action: 'deactivate', email: 'ghost@agency.kz', reason: REASON }),
    ).rejects.toThrow('User ghost@agency.kz not found');
  });
});
