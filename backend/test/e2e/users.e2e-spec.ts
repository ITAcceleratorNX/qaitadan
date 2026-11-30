import { Role } from '@prisma/client';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import { createUser } from '../support/factories';
import { API, type AuthSession, dataOf, loginAs } from '../support/http';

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

  it('администратор создаёт пользователя; пароль не возвращается', async () => {
    const response = await request(t.server)
      .post(`${API}/users`)
      .set(admin.auth)
      .send({
        email: 'New.Manager@Test.Local',
        password: 'Strong-pass-1',
        fullName: 'Новый менеджер',
        role: Role.SALES,
      })
      .expect(201);

    const user = dataOf<Record<string, unknown>>(response);
    expect(user).toMatchObject({
      email: 'new.manager@test.local',
      role: 'SALES',
      isActive: true,
    });
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('отклоняет повторный email (без учёта регистра в коде) с 409', async () => {
    const existing = await createUser(t.prisma);

    await request(t.server)
      .post(`${API}/users`)
      .set(admin.auth)
      .send({
        email: existing.email.toUpperCase(),
        password: 'Strong-pass-1',
        fullName: 'Дубль',
        role: Role.SALES,
      })
      .expect(409);
  });

  it('меняет роль пользователя', async () => {
    const user = await createUser(t.prisma, { role: Role.SALES });

    const response = await request(t.server)
      .patch(`${API}/users/${user.id}/role`)
      .set(admin.auth)
      .send({ role: Role.TEAM_LEAD })
      .expect(200);

    expect(dataOf<{ role: string }>(response).role).toBe('TEAM_LEAD');
  });

  it('управлять пользователями может только администратор', async () => {
    const sales = await loginAs(t.server, t.prisma, Role.SALES);

    await request(t.server).get(`${API}/users`).set(sales.auth).expect(403);
    await request(t.server)
      .post(`${API}/users`)
      .set(sales.auth)
      .send({
        email: 'x@test.local',
        password: 'Strong-pass-1',
        fullName: 'X',
        role: Role.ADMIN,
      })
      .expect(403);
  });

  it('список исполнителей для назначения доступен операционному директору', async () => {
    const ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);

    const response = await request(t.server)
      .get(`${API}/users/assignees`)
      .set(ops.auth)
      .expect(200);

    const { items } = dataOf<{ items: { id: string }[] }>(response);
    expect(items.map((u) => u.id)).toContain(ops.user.id);
  });

  it('возвращает 404 для несуществующего пользователя', async () => {
    await request(t.server)
      .get(`${API}/users/00000000-0000-0000-0000-000000000000`)
      .set(admin.auth)
      .expect(404);
  });
});
