import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type ProjectView,
  projectActor,
  signedProject,
} from '../support/projects';
import { createEmployee } from '../support/factories';
import {
  type AcceptanceView,
  type EventView,
  type WorkTaskView,
  workFixture,
} from '../support/work';

/** Стратсессия в задачнике: системная задача повторяет пункт проекта (ADR-28 D8). */
describe('Задачник: системная задача стратсессии', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let ceo: ApiClient;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    ceo = (await salesActor(t, [Role.CEO])).api;
  });
  afterAll(async () => {
    await t.close();
  });
  const timed = {
    title: 'Стратсессия',
    startsAt: '2026-12-10T14:00:00+05:00',
    endsAt: '2026-12-10T16:00:00+05:00',
  };
  async function systemTask(api: ApiClient, projectId: string) {
    const page = dataOf<{ items: WorkTaskView[] }>(
      await api.get(`/tasks?projectId=${projectId}`).expect(200),
    );
    return page.items.filter((task) => task.type === 'STRATEGY_SESSION');
  }

  it('поставлена организатору → в работе → после отмены снова поставлена → проведена и принята', async () => {
    const f = await workFixture(t, ops, accountant);
    const [created] = await systemTask(f.owner.api, f.project.id);
    expect(created).toMatchObject({
      status: 'ASSIGNED',
      assignerUserId: f.owner.user.id,
      assigneeEmployeeId: f.owner.employee.id,
    });
    if (!created) throw new Error('No system task');

    // Руками задачу не двигают и второй такой же не ставят
    const manual = await f.owner.api
      .post(`/tasks/${created.id}/start`, { version: created.version })
      .expect(422);
    expect(errorOf(manual).code).toBe('TASK_SYSTEM_MANAGED');
    const duplicate = await f.owner.api
      .post('/tasks', {
        title: 'Ещё одна стратсессия',
        type: 'STRATEGY_SESSION',
        projectId: f.project.id,
        assigneeEmployeeId: f.owner.employee.id,
      })
      .expect(422);
    expect(errorOf(duplicate).code).toBe('TASK_SYSTEM_MANAGED');

    const event = dataOf<EventView>(
      await f.owner.api
        .post('/events', { ...timed, projectId: f.project.id })
        .expect(201),
    );
    expect((await systemTask(f.owner.api, f.project.id))[0]?.status).toBe(
      'IN_PROGRESS',
    );
    await f.owner.api
      .post(`/events/${event.id}/cancel`, {
        version: event.version,
        reason: 'Клиент заболел',
      })
      .expect(200);
    expect((await systemTask(f.owner.api, f.project.id))[0]?.status).toBe(
      'ASSIGNED',
    );

    const next = dataOf<EventView>(
      await f.owner.api
        .post('/events', { ...timed, projectId: f.project.id })
        .expect(201),
    );
    const approved = dataOf<EventView>(
      await ceo
        .post(`/events/${next.id}/approve`, { version: next.version })
        .expect(200),
    );
    await f.owner.api
      .post(`/events/${next.id}/complete`, { version: approved.version })
      .expect(200);
    const tasks = await systemTask(f.owner.api, f.project.id);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.status).toBe('ACCEPTED');
    const acceptance = dataOf<AcceptanceView>(
      await f.owner.api.get(`/tasks/${created.id}/acceptance`).expect(200),
    );
    expect(acceptance).toMatchObject({
      acceptedById: f.owner.user.id,
      acceptedVolume: '0',
    });
    expect(
      await t.prisma.auditLog.count({
        where: { entityType: 'Task', entityId: created.id },
      }),
    ).toBe(5);
  });

  it('новый ответственный получает ту же задачу', async () => {
    const f = await workFixture(t, ops, accountant);
    const other = await projectActor(t, Role.OPERATIONS_MARKETER);
    const project = dataOf<ProjectView>(
      await ops.get(`/projects/${f.project.id}`).expect(200),
    );
    const [before] = await systemTask(ops, f.project.id);
    await ops
      .patch(`/projects/${f.project.id}`, {
        version: project.version,
        responsibleUserId: other.user.id,
      })
      .expect(200);
    const after = await systemTask(ops, f.project.id);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({
      id: before?.id,
      status: 'ASSIGNED',
      assignerUserId: other.user.id,
      assigneeEmployeeId: other.employee.id,
    });
  });

  it('организатор без карточки получает задачу, когда карточку связывают с учётной записью', async () => {
    // Ответственным выбирают только с карточкой; пункт без карточки — прежние данные,
    // которые миграция не смогла перенести в задачник
    const owner = await salesActor(
      t,
      [Role.OPERATIONS_MARKETER],
      [t.directions.QAITADAN],
    );
    const { project } = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    await t.prisma.projectStrategySession.create({
      data: { projectId: project.id, ownerUserId: owner.user.id },
    });
    expect(await systemTask(ops, project.id)).toEqual([]);

    const employee = await createEmployee(t.prisma, {
      email: 'organizer@test.local',
      phone: '+77001112233',
    });
    await ops
      .put(`/employees/${employee.id}/account`, {
        userId: owner.user.id,
        version: employee.version,
      })
      .expect(200);
    const [task] = await systemTask(ops, project.id);
    expect(task).toMatchObject({
      status: 'ASSIGNED',
      assignerUserId: owner.user.id,
      assigneeEmployeeId: employee.id,
    });
  });
});
