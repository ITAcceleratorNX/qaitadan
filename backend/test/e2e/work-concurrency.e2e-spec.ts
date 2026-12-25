import { AuditWriter } from '../../src/platform/audit/audit-writer';
import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { projectActor, assignProject } from '../support/projects';
import {
  workFixture,
  workTask,
  submitTask,
  type WorkTaskView,
} from '../support/work';
describe('Задачи: конкуренция, передача постановщика и откат', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });
  it('двойное начало теряет одну гонку с 409, не создавая лишнюю историю', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    const responses = await Promise.all(
      [1, 2].map(() =>
        f.worker.api.post(`/tasks/${task.id}/start`, { version: 1 }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await t.prisma.taskStatusHistory.count({ where: { taskId: task.id } }),
    ).toBe(2);
  });
  it('приёмка и отмена не фиксируются одновременно', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await submitTask(f.worker.api, await workTask(f));
    const responses = await Promise.all([
      f.owner.api.post(`/tasks/${task.id}/accept`, {
        version: task.version,
      }),
      f.owner.api.post(`/tasks/${task.id}/cancel`, {
        version: task.version,
        reason: 'Отменена',
      }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const stored = await t.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    });
    const count = await t.prisma.taskAcceptance.count({
      where: { taskId: task.id },
    });
    expect(count).toBe(stored.status === 'ACCEPTED' ? 1 : 0);
    expect(
      await t.prisma.taskStatusHistory.count({ where: { taskId: task.id } }),
    ).toBe(4);
  });
  it('ошибка аудита откатывает статус, приёмку, историю и версии родителей', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await submitTask(f.worker.api, await workTask(f));
    const parent = await t.prisma.project.findUniqueOrThrow({
      where: { id: f.project.id },
    });
    const audit = t.app.get(AuditWriter);
    const original = audit.recordChange.bind(audit);
    const fault = jest
      .spyOn(audit, 'recordChange')
      .mockImplementation(async (entry) => {
        if (entry.entityType === 'TaskAcceptance')
          throw new Error('Injected audit failure');
        return original(entry);
      });
    try {
      await f.owner.api
        .post(`/tasks/${task.id}/accept`, {
          version: task.version,
        })
        .expect(500);
    } finally {
      fault.mockRestore();
    }
    expect(
      await t.prisma.task.findUniqueOrThrow({ where: { id: task.id } }),
    ).toMatchObject({
      status: 'ON_REVIEW',
      version: task.version,
      acceptedAt: null,
    });
    expect(
      await t.prisma.taskAcceptance.count({ where: { taskId: task.id } }),
    ).toBe(0);
    expect(
      await t.prisma.taskStatusHistory.count({ where: { taskId: task.id } }),
    ).toBe(3);
    expect(
      (await t.prisma.project.findUniqueOrThrow({ where: { id: parent.id } }))
        .version,
    ).toBe(parent.version);
  });
  it('передаёт задачу отключённого постановщика только допустимому новому, с аудитом', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await submitTask(f.worker.api, await workTask(f));
    const next = await projectActor(t, Role.OPERATIONS_MARKETER);
    await assignProject(ops, f.project.id, next);
    await ops
      .post(`/tasks/${task.id}/reassign-assigner`, {
        version: task.version,
        assignerUserId: next.user.id,
      })
      .expect(422);
    await t.prisma.user.update({
      where: { id: f.owner.user.id },
      data: { isActive: false },
    });
    const invalid = await projectActor(t, Role.SALES_HEAD);
    await ops
      .post(`/tasks/${task.id}/reassign-assigner`, {
        version: task.version,
        assignerUserId: invalid.user.id,
      })
      .expect(403);
    const foreign = await projectActor(t, Role.OPERATIONS_MARKETER);
    await ops
      .post(`/tasks/${task.id}/reassign-assigner`, {
        version: task.version,
        assignerUserId: foreign.user.id,
      })
      .expect(404);
    const after = dataOf<WorkTaskView>(
      await ops
        .post(`/tasks/${task.id}/reassign-assigner`, {
          version: task.version,
          assignerUserId: next.user.id,
        })
        .expect(200),
    );
    expect(after.assignerUserId).toBe(next.user.id);
    await f.owner.api.get(`/tasks/${task.id}`).expect(401);
    await next.api
      .post(`/tasks/${task.id}/accept`, {
        version: after.version,
      })
      .expect(200);
    const logs = await t.prisma.auditLog.findMany({
      where: { entityType: 'Task', entityId: task.id },
    });
    expect(JSON.stringify(logs.map((a) => a.changes))).toContain(next.user.id);
  });
  it('сотрудник может быть уволен при действующей учётной записи, это тоже основание передачи', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    const next = await projectActor(t, Role.OPERATIONS_MARKETER);
    await assignProject(ops, f.project.id, next);
    await t.prisma.employee.update({
      where: { id: f.owner.employee.id },
      data: { isActive: false },
    });
    await ops
      .post(`/tasks/${task.id}/reassign-assigner`, {
        version: task.version,
        assignerUserId: next.user.id,
      })
      .expect(200);
  });
  it('увольнение получателя не мешает передать и принять уже сданную работу', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await submitTask(f.worker.api, await workTask(f));
    const next = await salesActor(t, [Role.OPERATIONS_DIRECTOR]);
    await t.prisma.user.update({
      where: { id: f.owner.user.id },
      data: { isActive: false },
    });
    await t.prisma.employee.update({
      where: { id: f.worker.employee.id },
      data: { isActive: false },
    });
    const after = dataOf<WorkTaskView>(
      await ops
        .post(`/tasks/${task.id}/reassign-assigner`, {
          version: task.version,
          assignerUserId: next.user.id,
        })
        .expect(200),
    );
    await next.api
      .post(`/tasks/${task.id}/accept`, {
        version: after.version,
      })
      .expect(200);
  });
  it('постановщик вне проекта: директор берёт задачу себе и возвращает на доработку', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await submitTask(f.worker.api, await workTask(f));
    const director = await salesActor(t, [Role.OPERATIONS_DIRECTOR]);
    const offered = async (api: ApiClient) =>
      dataOf<{ canTakeOver: boolean }>(
        await api.get(`/tasks/${task.id}`).expect(200),
      ).canTakeOver;
    const take = () =>
      director.api.post(`/tasks/${task.id}/reassign-assigner`, {
        version: task.version,
        assignerUserId: director.user.id,
      });
    expect(await offered(director.api)).toBe(false);
    expect(errorOf(await take().expect(422)).code).toBe(
      'TASK_ASSIGNER_AVAILABLE',
    );
    await t.prisma.projectAssignment.updateMany({
      where: { projectId: f.project.id, employeeId: f.owner.employee.id },
      data: { validTo: new Date('2026-12-02'), endReason: 'REMOVED' },
    });
    expect(await offered(director.api)).toBe(true);
    expect(await offered(f.worker.api)).toBe(false);
    const taken = dataOf<WorkTaskView>(await take().expect(200));
    expect(await offered(director.api)).toBe(false);
    await director.api
      .post(`/tasks/${task.id}/rework`, {
        version: taken.version,
        comment: 'Меняется исполнитель',
      })
      .expect(200);
  });
});
