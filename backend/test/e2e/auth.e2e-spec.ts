import { Role } from '../support/roles';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import {
  TEST_PASSWORD,
  createEmployee,
  createUser,
} from '../support/factories';
import * as passwords from '../../src/platform/security/password';
import { API, dataOf, errorOf, loginAs, postLogin } from '../support/http';

describe('Auth (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('выдаёт JWT и данные пользователя при верном пароле', async () => {
    const user = await createUser(t.prisma, { roles: [Role.ADMIN] });

    const response = await request(t.server)
      .post(`${API}/auth/login`)
      .send({ email: user.email.toUpperCase(), password: TEST_PASSWORD })
      .expect(200);

    const body = dataOf<{
      accessToken: string;
      expiresInSeconds: number;
      user: Record<string, unknown>;
    }>(response);
    expect(body.expiresInSeconds).toBe(900);
    expect(body.accessToken.split('.')).toHaveLength(3);
    expect(body.user).toMatchObject({
      id: user.id,
      roles: [
        { roleId: t.roles.ADMIN, name: 'Администратор', directionIds: null },
      ],
      employeeId: null,
    });
    expect(body.user.grants).toContainEqual({
      permission: 'users.manage',
      scope: 'ALL',
      directionIds: null,
    });
    expect(body.user).not.toHaveProperty('passwordHash');
  });

  it('отвечает одинаково на неверный пароль и несуществующий email', async () => {
    const user = await createUser(t.prisma);

    const wrongPassword = await request(t.server)
      .post(`${API}/auth/login`)
      .send({ email: user.email, password: 'wrong-password' })
      .expect(401);
    const unknownEmail = await request(t.server)
      .post(`${API}/auth/login`)
      .send({ email: 'nobody@test.local', password: TEST_PASSWORD })
      .expect(401);

    expect(errorOf(wrongPassword).message).toBe(errorOf(unknownEmail).message);
  });

  it('не пускает деактивированного пользователя', async () => {
    const user = await createUser(t.prisma, { isActive: false });

    await request(t.server)
      .post(`${API}/auth/login`)
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(401);
  });

  it('токен содержит только id пользователя и сессии: без email и ролей', async () => {
    const { token, user } = await loginAs(t.server, t.prisma, Role.ADMIN);

    const payload = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString(),
    ) as Record<string, unknown>;

    expect(Object.keys(payload).sort()).toEqual([
      'aud',
      'exp',
      'iat',
      'iss',
      'sid',
      'sub',
    ]);
    expect(payload.sub).toBe(user.id);
  });

  it('GET /auth/me возвращает роли, сотрудника и права текущего пользователя', async () => {
    const session = await loginAs(
      t.server,
      t.prisma,
      Role.SALES_HEAD,
      Role.FINANCIER,
    );
    const employee = await createEmployee(t.prisma, {
      userId: session.user.id,
    });

    const response = await request(t.server)
      .get(`${API}/auth/me`)
      .set(session.auth)
      .expect(200);

    const me = dataOf<{ grants: { permission: string }[] }>(response);
    const directionIds = Object.values(t.directions).sort();
    expect(me).toMatchObject({
      id: session.user.id,
      // В порядке ролей (roles.sort_order): РОП раньше финансиста
      roles: [
        { roleId: t.roles.SALES_HEAD, directionIds },
        { roleId: t.roles.FINANCIER, directionIds: null },
      ],
      employeeId: employee.id,
    });
    const grantsOf = (permission: string) =>
      me.grants.filter((grant) => grant.permission === permission);
    expect(grantsOf('deal.read')).toEqual([
      { permission: 'deal.read', scope: 'RESPONSIBLE', directionIds },
    ]);
    expect(grantsOf('deal.amount.read')).toEqual([
      { permission: 'deal.amount.read', scope: 'ALL', directionIds: null },
      { permission: 'deal.amount.read', scope: 'RESPONSIBLE', directionIds },
    ]);
    expect(grantsOf('users.manage')).toEqual([]);
  });

  it('отклоняет запрос без токена и с испорченным токеном', async () => {
    await request(t.server).get(`${API}/auth/me`).expect(401);
    await request(t.server)
      .get(`${API}/auth/me`)
      .set({ Authorization: 'Bearer not-a-jwt' })
      .expect(401);
  });

  it('токен перестаёт работать сразу после деактивации пользователя', async () => {
    const session = await loginAs(t.server, t.prisma, Role.PERFORMER);
    await t.prisma.user.update({
      where: { id: session.user.id },
      data: { isActive: false },
    });

    await request(t.server).get(`${API}/auth/me`).set(session.auth).expect(401);
  });

  it('валидирует тело запроса входа', async () => {
    const response = await request(t.server)
      .post(`${API}/auth/login`)
      .send({ email: 'not-an-email' })
      .expect(400);

    expect(errorOf(response).code).toBe('VALIDATION_FAILED');
  });

  it('сравнивает пароль и для несуществующего email: время ответа его не выдаёт (SEC-5)', async () => {
    const verify = jest.spyOn(passwords, 'verifyPassword');
    try {
      await postLogin(t.server, 'nobody@test.local', TEST_PASSWORD).expect(401);

      expect(verify).toHaveBeenCalledTimes(1);
      // Хеш с рабочей стоимостью bcrypt: с более дешёвым ответ был бы быстрее
      expect(verify.mock.calls[0]?.[1]).toMatch(/^\$2b\$12\$/);
    } finally {
      verify.mockRestore();
    }
  });
});
