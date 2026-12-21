import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createDeal } from '../support/factories';
import { metricDelta, scrapeMetrics } from '../support/metrics';
import {
  workFixture,
  workTask,
  submitTask,
  submission,
  type WorkTaskView,
  type AcceptanceView,
} from '../support/work';
import { type ScopeView, holdProlongationCall } from '../support/projects';
describe('Задачи: работа, история и принятые единицы', () => {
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
  it('проходит доработку и приёмку, хранит факт точно и возвращает ту же приёмку при повторе', async () => {
    const metricsBefore = await scrapeMetrics(t);
    const f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    const submitted = await submitTask(f.worker.api, task);
    const rework = dataOf<WorkTaskView>(
      await f.owner.api
        .post(`/tasks/${task.id}/rework`, {
          version: submitted.version,
          comment: 'Уточнить монтаж',
        })
        .expect(200),
    );
    const second = dataOf<WorkTaskView>(
      await f.worker.api
        .post(`/tasks/${task.id}/submit`, {
          version: rework.version,
          ...submission(task, '1.005'),
        })
        .expect(200),
    );
    const accepted = dataOf<AcceptanceView>(
      await f.owner.api
        .post(`/tasks/${task.id}/accept`, {
          version: second.version,
        })
        .expect(200),
    );
    const repeated = dataOf<AcceptanceView>(
      await f.owner.api
        .post(`/tasks/${task.id}/accept`, {
          version: second.version,
        })
        .expect(200),
    );
    expect(repeated).toEqual(accepted);
    // Проект создан через API; повторная приёмка не считается
    const metricsAfter = await scrapeMetrics(t);
    expect(
      metricDelta(metricsBefore, metricsAfter, 'projects_created_total'),
    ).toBe(1);
    expect(
      metricDelta(metricsBefore, metricsAfter, 'task_acceptances_total'),
    ).toBe(1);
    expect(accepted.acceptedVolume).toBe('1.005');
    expect(
      await t.prisma.taskAcceptance.count({ where: { taskId: task.id } }),
    ).toBe(1);
    const history = dataOf<{
      items: { toStatus: string; seqNo: number }[];
      nextCursor: string | null;
    }>(await f.worker.api.get(`/tasks/${task.id}/history`).expect(200));
    expect(history.items.map((h) => h.toStatus)).toEqual([
      'ASSIGNED',
      'IN_PROGRESS',
      'ON_REVIEW',
      'REWORK',
      'ON_REVIEW',
      'ACCEPTED',
    ]);
    expect(history.items.map((h) => h.seqNo)).toEqual([1, 2, 3, 4, 5, 6]);
    const scope = dataOf<{ items: ScopeView[] }>(
      await f.worker.api
        .get(`/projects/${f.project.id}/scope-items`)
        .expect(200),
    );
    expect(scope.items.find((i) => i.id === f.item.id)?.completedVolume).toBe(
      '1.005',
    );
    await holdProlongationCall(f.owner.api, f.project.latestPeriod.id);
    const prolonged = dataOf<{ nextPeriod: { items: ScopeView[] } }>(
      await f.owner.api
        .post(`/project-periods/${f.project.latestPeriod.id}/prolongation`, {
          version: 1,
          result: 'EXTENDED',
        })
        .expect(200),
    );
    expect(
      prolonged.nextPeriod.items.every((i) => i.completedVolume === '0'),
    ).toBe(true);
    await f.owner.api
      .post(`/tasks/${task.id}/cancel`, { version: 6, reason: 'Передумали' })
      .expect(422);
    await f.owner.api.delete(`/tasks/${task.id}`, { version: 6 }).expect(422);
  });
  it('начинает и сдаёт только получатель; руководство не подменяет постановщика на приёмке', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    expect(
      errorOf(
        await ops.post(`/tasks/${task.id}/start`, { version: 1 }).expect(403),
      ).code,
    ).toBe('TASK_EXECUTION_FORBIDDEN');
    const submitted = await submitTask(f.worker.api, task);
    await ops
      .post(`/tasks/${task.id}/accept`, {
        version: submitted.version,
      })
      .expect(403);
    await f.worker.api
      .post(`/tasks/${task.id}/accept`, {
        version: submitted.version,
      })
      .expect(403);
    // Объём приёмки — количество сданной версии, задать его вручную нельзя
    await f.owner.api
      .post(`/tasks/${task.id}/accept`, {
        version: submitted.version,
        acceptedVolume: '1',
      })
      .expect(400);
    expect(
      await t.prisma.taskAcceptance.count({ where: { taskId: task.id } }),
    ).toBe(0);
    expect(
      (await t.prisma.task.findUniqueOrThrow({ where: { id: task.id } }))
        .status,
    ).toBe('ON_REVIEW');
  });
  it('удаляет лишь неначатую, отменяет начатую с причиной и сохраняет журнал', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    await f.owner.api
      .post(`/tasks/${task.id}/cancel`, { version: 1, reason: 'Ошибочная' })
      .expect(422);
    await f.owner.api.delete(`/tasks/${task.id}`, { version: 1 }).expect(200);
    await f.owner.api.get(`/tasks/${task.id}`).expect(404);
    const deleted = await t.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    });
    expect(deleted.deletedById).toBe(f.owner.user.id);
    expect(
      await t.prisma.taskStatusHistory.count({ where: { taskId: task.id } }),
    ).toBe(1);
    const another = await workTask(f, 'Начатая');
    const started = dataOf<WorkTaskView>(
      await f.worker.api
        .post(`/tasks/${another.id}/start`, { version: 1 })
        .expect(200),
    );
    await f.owner.api
      .delete(`/tasks/${another.id}`, { version: started.version })
      .expect(422);
    await f.owner.api
      .post(`/tasks/${another.id}/cancel`, {
        version: started.version,
        reason: '  ',
      })
      .expect(400);
    const cancelled = dataOf<WorkTaskView>(
      await f.owner.api
        .post(`/tasks/${another.id}/cancel`, {
          version: started.version,
          reason: 'Съёмка отменена клиентом',
        })
        .expect(200),
    );
    expect(cancelled.status).toBe('CANCELLED');
    await f.worker.api.get(`/tasks/${another.id}`).expect(200);
    const audits = await t.prisma.auditLog.findMany({
      where: { entityType: 'Task', entityId: another.id },
    });
    expect(audits.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(audits.map((a) => a.changes))).not.toContain(
      f.worker.employee.fullName,
    );
  });
  it('личная задача по сделке не открывает продажи и не требует фиктивного объёма', async () => {
    const f = await workFixture(t, ops, accountant);
    const deal = await createDeal(t.prisma, {
      title: 'Минимальный контекст',
      directionId: t.directions.ADWAVE,
    });
    const task = dataOf<WorkTaskView>(
      await ops
        .post('/tasks', {
          title: 'Созвон',
          dealId: deal.id,
          assigneeEmployeeId: f.worker.employee.id,
        })
        .expect(201),
    );
    await f.worker.api.get(`/deals/${deal.id}`).expect(403);
    const view = dataOf<WorkTaskView>(
      await f.worker.api.get(`/tasks/${task.id}`).expect(200),
    );
    expect(view.context).toEqual({
      type: 'deal',
      id: deal.id,
      title: deal.title,
      // Сделку исполнитель не открывает — ссылки на неё нет
      linked: false,
    });
    for (const key of ['amount', 'parent', 'client', 'contractId', 'finance'])
      expect(view).not.toHaveProperty(key);
    const submitted = await submitTask(f.worker.api, view);
    const accepted = dataOf<AcceptanceView>(
      await ops
        .post(`/tasks/${task.id}/accept`, { version: submitted.version })
        .expect(200),
    );
    expect(accepted).toMatchObject({ acceptedVolume: '0', workUnitId: null });
  });
  it('две конкурентные приёмки дают одну запись и одно увеличение факта', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await submitTask(f.worker.api, await workTask(f));
    const responses = await Promise.all(
      [1, 2].map(() =>
        f.owner.api.post(`/tasks/${task.id}/accept`, {
          version: task.version,
        }),
      ),
    );
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    const [first, second] = responses;
    if (!first || !second) throw new Error('Missing concurrent responses');
    expect(dataOf<AcceptanceView>(first).id).toBe(
      dataOf<AcceptanceView>(second).id,
    );
    expect(
      await t.prisma.taskAcceptance.count({ where: { taskId: task.id } }),
    ).toBe(1);
  });
  it('сохраняет единицу зафиксированной позиции после архива справочника, но не выбирает её заново', async () => {
    const f = await workFixture(t, ops, accountant);
    const source = await t.prisma.projectScopeItem.findUniqueOrThrow({
      where: { id: f.item.id },
    });
    if (!source.workUnitId) throw new Error('No source unit');
    await t.prisma.workUnit.update({
      where: { id: source.workUnitId },
      data: { isActive: false },
    });
    try {
      const task = await submitTask(f.worker.api, await workTask(f));
      const accepted = dataOf<AcceptanceView>(
        await f.owner.api
          .post(`/tasks/${task.id}/accept`, {
            version: task.version,
          })
          .expect(200),
      );
      expect(accepted.workUnitId).toBe(source.workUnitId);
      await ops
        .post('/tasks', {
          title: 'Новый выбор',
          projectId: f.project.id,
          assigneeEmployeeId: f.worker.employee.id,
          workUnitId: source.workUnitId,
          plannedVolume: '1',
        })
        .expect(422);
    } finally {
      await t.prisma.workUnit.update({
        where: { id: source.workUnitId },
        data: { isActive: true },
      });
    }
  });
});
