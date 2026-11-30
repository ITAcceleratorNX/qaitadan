import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction, Role } from '@prisma/client';
import request from 'supertest';
import { AuditWriter } from '../../src/platform/audit/audit-writer';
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

  it('смена роли: кто, в каком запросе и что изменил', async () => {
    const user = await createUser(t.prisma, { role: Role.SALES });

    await request(t.server)
      .patch(`${API}/users/${user.id}/role`)
      .set(admin.auth)
      .set('X-Request-Id', 'audit-request-0001')
      .send({ role: Role.TEAM_LEAD })
      .expect(200);

    expect(await entriesFor(user.id)).toEqual([
      expect.objectContaining({
        action: AuditAction.UPDATE,
        actorUserId: admin.user.id,
        requestId: 'audit-request-0001',
        changes: { role: { from: 'SALES', to: 'TEAM_LEAD' } },
      }),
    ]);
  });

  it('не пишет запись, если роль не изменилась', async () => {
    const user = await createUser(t.prisma, { role: Role.SALES });

    await request(t.server)
      .patch(`${API}/users/${user.id}/role`)
      .set(admin.auth)
      .send({ role: Role.SALES })
      .expect(200);

    expect(await entriesFor(user.id)).toEqual([]);
  });

  it('создание пользователя: без пароля и хеша в журнале', async () => {
    const response = await request(t.server)
      .post(`${API}/users`)
      .set(admin.auth)
      .send({
        email: 'audited@test.local',
        password: 'Very-secret-pass-1',
        fullName: 'Новый сотрудник',
        role: Role.SALES,
      })
      .expect(201);

    const [entry] = await entriesFor(dataOf<{ id: string }>(response).id);
    expect(entry).toMatchObject({
      action: AuditAction.CREATE,
      actorUserId: admin.user.id,
    });
    const changes = JSON.stringify(entry?.changes);
    expect(changes).toContain('audited@test.local');
    expect(changes).not.toContain('Very-secret-pass-1');
    expect(changes).not.toContain('passwordHash');
  });

  it('откатывается вместе с бизнес-изменением', async () => {
    const txHost =
      t.app.get<TransactionHost<TransactionalAdapterPrisma>>(TransactionHost);
    const audit = t.app.get(AuditWriter);
    const user = await createUser(t.prisma, { role: Role.SALES });

    await expect(
      txHost.withTransaction(async () => {
        await txHost.tx.user.update({
          where: { id: user.id },
          data: { role: Role.ADMIN },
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
    expect(reloaded.role).toBe(Role.SALES);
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
