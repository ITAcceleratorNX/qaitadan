import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  projectActor,
  assignProject,
  type ScopeView,
  allocate,
} from '../support/projects';
import {
  workFixture,
  workTask,
  submitTask,
  type WorkTaskView,
  type AcceptanceView,
} from '../support/work';
describe('Задачи: роли, участие и границы контекста', () => {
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
  it.each(Object.values(Role))(
    '%s: чужая задача не открывается без области',
    async (role) => {
      const f = await workFixture(t, ops, accountant);
      const task = await workTask(f);
      const actor = await projectActor(t, role);
      const status =
        role === 'CEO' || role === 'OPERATIONS_DIRECTOR'
          ? 200
          : ['ADMIN', 'SALES', 'LAWYER'].includes(role)
            ? 403
            : 404;
      await actor.api.get(`/tasks/${task.id}`).expect(status);
      if (role === 'TEAM_LEAD' || role === 'OPERATIONS_MARKETER') {
        await assignProject(ops, f.project.id, actor);
        await actor.api.get(`/tasks/${task.id}`).expect(200);
      }
      if (role === 'SALES_HEAD')
        await actor.api
          .post('/tasks', {
            title: 'Нельзя',
            projectId: f.project.id,
            assigneeEmployeeId: f.worker.employee.id,
          })
          .expect(403);
    },
  );
  it('после снятия прежний токен читает личную историю без изменения задачи и доступа к проекту', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    // Пока участник в команде, проект задачи можно открыть
    expect(
      dataOf<WorkTaskView>(
        await f.worker.api.get(`/tasks/${task.id}`).expect(200),
      ).context.linked,
    ).toBe(true);
    await ops
      .post(`/project-assignments/${f.assignment.id}/end`, {
        version: f.assignment.version,
        endsOn: '2026-12-02',
      })
      .expect(200);
    await f.worker.api.get(`/projects/${f.project.id}`).expect(404);
    // Задача видна, но проект — без ссылки: интерфейс не ведёт в «Запись не найдена»
    expect(
      dataOf<WorkTaskView>(
        await f.worker.api.get(`/tasks/${task.id}`).expect(200),
      ).context.linked,
    ).toBe(false);
    await f.worker.api.get(`/tasks/${task.id}/history`).expect(200);
    await f.worker.api
      .post(`/tasks/${task.id}/start`, { version: task.version })
      .expect(403);
    const unrelated = await projectActor(t, Role.PERFORMER);
    await unrelated.api.get(`/tasks/${task.id}`).expect(404);
    const row = await t.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    });
    expect(row.status).toBe('ASSIGNED');
    expect(row.version).toBe(1);
  });
  it('различает маркетолога, SMM, таргетолога и любого участника, проверяет обоих в проекте', async () => {
    const f = await workFixture(t, ops, accountant);
    const designer = await projectActor(t, Role.PERFORMER, {
      projectRoleCode: 'DESIGNER',
    });
    const video = await projectActor(t, Role.PERFORMER, {
      projectRoleCode: 'VIDEOGRAPHER',
    });
    await assignProject(ops, f.project.id, designer);
    await assignProject(ops, f.project.id, video);
    const body = {
      title: 'Креатив',
      projectId: f.project.id,
      assigneeEmployeeId: designer.employee.id,
    };
    await f.owner.api.post('/tasks', body).expect(403);
    await f.worker.api.post('/tasks', body).expect(201);
    await designer.api
      .post('/tasks', { ...body, assigneeEmployeeId: video.employee.id })
      .expect(201);
    const foreign = await projectActor(t, Role.PERFORMER, {
      projectRoleCode: 'DESIGNER',
    });
    await f.worker.api
      .post('/tasks', { ...body, assigneeEmployeeId: foreign.employee.id })
      .expect(403);
    await t.prisma.employeeSpecialization.deleteMany({
      where: { employeeId: f.worker.employee.id },
    });
    await f.worker.api.post('/tasks', body).expect(403);
  });
  it('проектная область не объединяет направления разных ролей, личная задача остаётся доступна', async () => {
    const f = await workFixture(t, ops, accountant);
    const mixed = await projectActor(t, Role.TEAM_LEAD, {
      directionId: t.directions.ADWAVE,
      roles: [Role.TEAM_LEAD, Role.PERFORMER],
    });
    await t.prisma.employeeDirection.create({
      data: {
        employeeId: mixed.employee.id,
        directionId: t.directions.QAITADAN,
      },
    });
    const smm = await t.prisma.projectRole.findUniqueOrThrow({
      where: { code: 'SMM' },
    });
    if (!smm.specializationId) throw new Error('SMM has no specialization');
    await t.prisma.employeeSpecialization.create({
      data: {
        employeeId: mixed.employee.id,
        specializationId: smm.specializationId,
      },
    });
    const project = dataOf<{ version: number }>(
      await ops.get(`/projects/${f.project.id}`).expect(200),
    );
    await ops
      .post(`/projects/${f.project.id}/assignments`, {
        version: project.version,
        employeeId: mixed.employee.id,
        projectRoleId: smm.id,
      })
      .expect(201);
    const task = await workTask(f);
    await mixed.api.get(`/tasks/${task.id}`).expect(404);
    const personal = dataOf<WorkTaskView>(
      await ops
        .post('/tasks', {
          title: 'Личная',
          projectId: f.project.id,
          assigneeEmployeeId: mixed.employee.id,
        })
        .expect(201),
    );
    await mixed.api.get(`/tasks/${personal.id}`).expect(200);
    await mixed.api
      .post('/tasks', {
        title: 'Чужое направление',
        projectId: f.project.id,
        assigneeEmployeeId: f.worker.employee.id,
      })
      .expect(404);
  });
  it('факт исполнителя не включает чужие приёмки, у руководства точная сумма', async () => {
    const f = await workFixture(t, ops, accountant);
    const other = await projectActor(t, Role.PERFORMER, {
      projectRoleCode: 'SMM',
    });
    const assignment = await assignProject(ops, f.project.id, other);
    await allocate(ops, f.project.id, f.item.id, f.assignment.id, '1.125').then(
      (r) => {
        expect(r.status).toBe(200);
      },
    );
    await allocate(ops, f.project.id, f.item.id, assignment.id, '0.875').then(
      (r) => {
        expect(r.status).toBe(200);
      },
    );
    const first = await submitTask(f.worker.api, await workTask(f), '1.005');
    await f.owner.api
      .post(`/tasks/${first.id}/accept`, {
        version: first.version,
      })
      .expect(200);
    const second = dataOf<WorkTaskView>(
      await f.owner.api
        .post('/tasks', {
          title: 'Вторая часть',
          projectId: f.project.id,
          projectPeriodId: f.project.latestPeriod.id,
          scopeItemId: f.item.id,
          assigneeEmployeeId: other.employee.id,
          plannedVolume: '0.5',
        })
        .expect(201),
    );
    const submitted = await submitTask(other.api, second);
    dataOf<AcceptanceView>(
      await f.owner.api
        .post(`/tasks/${second.id}/accept`, {
          version: submitted.version,
        })
        .expect(200),
    );
    for (const [api, expected] of [
      [f.worker.api, '1.005'],
      [other.api, '0.5'],
      [ops, '1.505'],
    ] as const) {
      const scope = dataOf<{ items: ScopeView[] }>(
        await api.get(`/projects/${f.project.id}/scope-items`).expect(200),
      );
      expect(scope.items.find((i) => i.id === f.item.id)?.completedVolume).toBe(
        expected,
      );
    }
  });
});
