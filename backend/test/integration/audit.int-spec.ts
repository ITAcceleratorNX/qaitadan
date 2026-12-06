import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction } from '@prisma/client';
import { Role } from '../support/roles';
import request from 'supertest';
import { AuditWriter } from '../../src/platform/audit/audit-writer';
import { rolesBody } from '../support/accounts';
import { type TestApp, createTestApp } from '../support/app';
import { createUser } from '../support/factories';
import { API, type AuthSession, dataOf, loginAs } from '../support/http';

describe('Журнал изменений audit_log (§5.6)', () => {
  let t: TestApp;
  let admin: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await loginAs(t.server, t.prisma, Role.ADMIN);
  });

  afterAll(async () => {
    await t.close();
  });

  const entriesFor = (entityId: string) =>
    t.prisma.auditLog.findMany({
      where: { entityType: 'User', entityId },
      orderBy: { id: 'asc' },
    });

  it('смена ролей: кто, в каком запросе и что изменил', async () => {
    const user = await createUser(t.prisma, { roles: [Role.PERFORMER] });

    await request(t.server)
      .put(`${API}/users/${user.id}/roles`)
      .set(admin.auth)
      .set('X-Request-Id', 'audit-request-0001')
      .send({ roles: rolesBody(t, [Role.PERFORMER, Role.TEAM_LEAD]) })
      .expect(200);

    const directionIds = Object.values(t.directions).sort();
    const performer = {
      roleId: t.roles.PERFORMER,
      name: 'Исполнитель',
      directionIds,
    };
    expect(await entriesFor(user.id)).toEqual([
      expect.objectContaining({
        action: AuditAction.UPDATE,
        actorUserId: admin.user.id,
        requestId: 'audit-request-0001',
        ip: expect.stringMatching(/127\.0\.0\.1|::1/) as string,
        changes: {
          roles: {
            from: [performer],
            to: [
              { roleId: t.roles.TEAM_LEAD, name: 'Тимлид', directionIds },
              performer,
            ],
          },
        },
        reason: null,
      }),
    ]);
  });

  it('не пишет запись, если набор ролей тот же, даже в другом порядке', async () => {
    const user = await createUser(t.prisma, {
      roles: [Role.TEAM_LEAD, Role.PERFORMER],
    });

    await request(t.server)
      .put(`${API}/users/${user.id}/roles`)
      .set(admin.auth)
      .send({
        roles: rolesBody(
          t,
          [Role.PERFORMER, Role.TEAM_LEAD],
          Object.values(t.directions).reverse(),
        ),
      })
      .expect(200);

    expect(await entriesFor(user.id)).toEqual([]);
  });

  it('создание пользователя: без пароля и хеша в журнале', async () => {
    const response = await request(t.server)
      .post(`${API}/users`)
      .set(admin.auth)
      .send({
        email: 'audited@test.local',
        fullName: 'Новый сотрудник',
        roles: rolesBody(t, [Role.PERFORMER]),
      })
      .expect(201);

    const { user, oneTimePassword } = dataOf<{
      user: { id: string };
      oneTimePassword: string;
    }>(response);
    const [entry] = await entriesFor(user.id);
    expect(entry).toMatchObject({
      action: AuditAction.CREATE,
      actorUserId: admin.user.id,
    });
    const changes = JSON.stringify(entry?.changes);
    expect(changes).toContain('audited@test.local');
    expect(changes).not.toContain(oneTimePassword);
    expect(changes).not.toContain('passwordHash');
  });

  it('откатывается вместе с бизнес-изменением', async () => {
    const txHost =
      t.app.get<TransactionHost<TransactionalAdapterPrisma>>(TransactionHost);
    const audit = t.app.get(AuditWriter);
    const user = await createUser(t.prisma, { fullName: 'До изменения' });

    await expect(
      txHost.withTransaction(async () => {
        await txHost.tx.user.update({
          where: { id: user.id },
          data: { fullName: 'После изменения' },
        });
        await audit.record({
          action: AuditAction.UPDATE,
          entityType: 'User',
          entityId: user.id,
        });
        throw new Error('business failure');
      }),
    ).rejects.toThrow('business failure');

    const reloaded = await t.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(reloaded.fullName).toBe('До изменения');
    expect(await entriesFor(user.id)).toEqual([]);
  });

  it('вне HTTP-запроса (CLI, фоновые задачи) автор и requestId пустые', async () => {
    const user = await createUser(t.prisma);

    await t.app.get(AuditWriter).record({
      action: AuditAction.STATUS_CHANGE,
      entityType: 'User',
      entityId: user.id,
    });

    expect(await entriesFor(user.id)).toEqual([
      expect.objectContaining({ actorUserId: null, requestId: null }),
    ]);
  });
});
