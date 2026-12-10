import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { allocate, assignProject, projectActor } from '../support/projects';
import {
  workFixture,
  workTask,
  submitTask,
  type WorkFixture,
  type WorkTaskView,
} from '../support/work';

interface VolumeView {
  scopeItemId: string;
  assignmentId: string;
  employeeId: string;
  active: boolean;
  allocated: string | null;
  accepted: string;
  reserved: string;
  executionRemainder: string | null;
  available: string;
}
interface OptionView {
  employeeId: string;
  allocations: {
    assignmentId: string;
    scopeItemId: string;
    available: string;
  }[];
}

describe('Задачи: резерв объёма, правка и остатки (ADR-28 D2, D6)', () => {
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
  function counted(f: WorkFixture, plannedVolume: string) {
    return f.owner.api.post('/tasks', {
      title: 'Ролики',
      projectId: f.project.id,
      projectPeriodId: f.project.latestPeriod.id,
      scopeItemId: f.item.id,
      assigneeEmployeeId: f.worker.employee.id,
      plannedVolume,
    });
  }
  async function volumes(api: ApiClient, f: WorkFixture) {
    return dataOf<VolumeView[]>(
      await api.get(`/projects/${f.project.id}/volumes`).expect(200),
    );
  }

  it('резервирует план в распределении: сверх остатка — ошибка с доступным', async () => {
    const f = await workFixture(t, ops, accountant);
    await workTask(f); // 1.125 из 2
    const over = errorOf(await counted(f, '1').expect(422));
    expect(over).toMatchObject({
      code: 'TASK_VOLUME_OVER_ALLOCATION',
      details: { available: '0.875' },
    });
    await counted(f, '0.875').expect(201);
    const [row] = await volumes(f.owner.api, f);
    expect(row).toMatchObject({
      assignmentId: f.assignment.id,
      employeeId: f.worker.employee.id,
      active: true,
      allocated: '2',
      accepted: '0',
      reserved: '2',
      executionRemainder: '2',
      available: '0',
    });
    expect(errorOf(await counted(f, '0.001').expect(422)).code).toBe(
      'TASK_VOLUME_OVER_ALLOCATION',
    );
  });

  it('учитываемая задача без распределения исполнителю не ставится', async () => {
    const f = await workFixture(t, ops, accountant);
    const other = await projectActor(t, Role.PERFORMER);
    await assignProject(ops, f.project.id, other);
    const response = await f.owner.api
      .post('/tasks', {
        title: 'Без распределения',
        projectId: f.project.id,
        projectPeriodId: f.project.latestPeriod.id,
        scopeItemId: f.item.id,
        assigneeEmployeeId: other.employee.id,
        plannedVolume: '1',
      })
      .expect(422);
    expect(errorOf(response).code).toBe('TASK_ALLOCATION_REQUIRED');
  });

  it('постановщик правит поля открытой задачи, план проходит проверку резерва, на проверке правка закрыта', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    await counted(f, '0.5').expect(201);
    const over = await f.owner.api
      .patch(`/tasks/${task.id}`, {
        version: task.version,
        plannedVolume: '1.6',
      })
      .expect(422);
    expect(errorOf(over)).toMatchObject({
      code: 'TASK_VOLUME_OVER_ALLOCATION',
      details: { available: '1.5' },
    });
    const edited = dataOf<WorkTaskView>(
      await f.owner.api
        .patch(`/tasks/${task.id}`, {
          version: task.version,
          title: 'Три ролика',
          plannedVolume: '1.5',
          dueAt: '2026-12-20T12:00:00Z',
        })
        .expect(200),
    );
    expect(edited).toMatchObject({
      title: 'Три ролика',
      plannedVolume: '1.5',
      version: task.version + 1,
    });
    await f.worker.api
      .patch(`/tasks/${task.id}`, { version: edited.version, title: 'Моё' })
      .expect(403);
    const submitted = await submitTask(f.worker.api, edited);
    const locked = await f.owner.api
      .patch(`/tasks/${task.id}`, { version: submitted.version, title: 'X' })
      .expect(409);
    expect(errorOf(locked).code).toBe('TASK_FIELDS_LOCKED');
  });

  it('персональный план не сокращается ниже принятого и поставленного', async () => {
    const f = await workFixture(t, ops, accountant);
    await workTask(f);
    const response = await allocate(
      ops,
      f.project.id,
      f.item.id,
      f.assignment.id,
      '1',
    );
    expect(response.status).toBe(422);
    expect(errorOf(response)).toMatchObject({
      code: 'PROJECT_SCOPE_BELOW_COMMITTED',
      details: { committed: '1.125' },
    });
    const ok = await allocate(
      ops,
      f.project.id,
      f.item.id,
      f.assignment.id,
      '1.125',
    );
    expect(ok.status).toBe(200);
  });

  it('исполнитель видит только свои объёмы, форма постановки — получателей и доступное', async () => {
    const f = await workFixture(t, ops, accountant);
    const other = await projectActor(t, Role.PERFORMER);
    const second = await assignProject(ops, f.project.id, other);
    expect(
      (await allocate(ops, f.project.id, f.item.id, second.id, '1')).status,
    ).toBe(200);
    expect(await volumes(f.owner.api, f)).toHaveLength(2);
    const own = await volumes(f.worker.api, f);
    expect(own.map((r) => r.employeeId)).toEqual([f.worker.employee.id]);
    const options = dataOf<OptionView[]>(
      await f.owner.api
        .get(`/tasks/options?projectId=${f.project.id}`)
        .expect(200),
    );
    const worker = options.find((o) => o.employeeId === f.worker.employee.id);
    expect(worker?.allocations).toEqual([
      expect.objectContaining({
        assignmentId: f.assignment.id,
        scopeItemId: f.item.id,
        available: '2',
      }),
    ]);
  });
});
