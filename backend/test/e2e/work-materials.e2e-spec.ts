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
  submission,
  type SubmissionView,
  type WorkTaskView,
} from '../support/work';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('кадр'),
]).toString('base64');

interface TimelineView {
  kind: 'STATUS' | 'COMMENT' | 'CHANGE';
  toStatus?: string;
  comment?: string | null;
  body?: string;
  changes?: { field: string; from: string | null; to: string | null }[];
}

describe('Задачи: файлы, комментарии, лента, замена исполнителя и фильтры', () => {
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

  it('исполнитель прикладывает файл, версия ссылается на него, файл не попадает в документы сделки', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    const file = dataOf<{ id: string; mimeType: string }>(
      await f.worker.api
        .post(`/tasks/${task.id}/files`, { fileName: 'кадр.png', base64: PNG })
        .expect(201),
    );
    expect(file.mimeType).toBe('image/png');
    const spoofed = await f.worker.api
      .post(`/tasks/${task.id}/files`, { fileName: 'кадр.pdf', base64: PNG })
      .expect(422);
    expect(errorOf(spoofed).code).toBe('DOCUMENT_FILE_INVALID');
    await f.owner.api
      .post(`/tasks/${task.id}/files`, { fileName: 'чужой.png', base64: PNG })
      .expect(403);
    const started = dataOf<WorkTaskView>(
      await f.worker.api
        .post(`/tasks/${task.id}/start`, { version: task.version })
        .expect(200),
    );
    await f.worker.api
      .post(`/tasks/${task.id}/submit`, {
        version: started.version,
        ...submission(task),
        fileIds: [file.id],
      })
      .expect(200);
    const [version] = dataOf<(SubmissionView & { files: { id: string }[] })[]>(
      await f.owner.api.get(`/tasks/${task.id}/submissions`).expect(200),
    );
    expect(version?.files.map((x) => x.id)).toEqual([file.id]);
    const downloaded = dataOf<{ base64: string; mimeType: string }>(
      await f.owner.api.get(`/tasks/${task.id}/files/${file.id}`).expect(200),
    );
    expect(downloaded).toMatchObject({ base64: PNG, mimeType: 'image/png' });
    const locked = await f.worker.api
      .post(`/tasks/${task.id}/files`, { fileName: 'поздно.png', base64: PNG })
      .expect(409);
    expect(errorOf(locked).code).toBe('TASK_FIELDS_LOCKED');
    const other = dataOf<WorkTaskView>(
      await f.owner.api
        .post('/tasks', {
          title: 'Другая',
          projectId: f.project.id,
          assigneeEmployeeId: f.worker.employee.id,
        })
        .expect(201),
    );
    await f.owner.api.get(`/tasks/${other.id}/files/${file.id}`).expect(404);
  });

  it('комментарии и лента: переходы, правки и комментарии по времени', async () => {
    const f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    const edited = dataOf<WorkTaskView>(
      await f.owner.api
        .patch(`/tasks/${task.id}`, { version: task.version, title: 'Новое' })
        .expect(200),
    );
    await f.worker.api
      .post(`/tasks/${task.id}/comments`, { body: '  Уточните формат  ' })
      .expect(201);
    await f.worker.api
      .post(`/tasks/${task.id}/comments`, { body: '   ' })
      .expect(400);
    await submitTask(f.worker.api, edited);
    const comments = dataOf<{ body: string; authorId: string }[]>(
      await f.owner.api.get(`/tasks/${task.id}/comments`).expect(200),
    );
    expect(comments).toEqual([
      expect.objectContaining({
        body: 'Уточните формат',
        authorId: f.worker.user.id,
      }),
    ]);
    const timeline = dataOf<TimelineView[]>(
      await f.owner.api.get(`/tasks/${task.id}/timeline`).expect(200),
    );
    expect(timeline.map((e) => e.kind)).toEqual(
      expect.arrayContaining(['STATUS', 'CHANGE', 'COMMENT']),
    );
    expect(timeline.find((e) => e.kind === 'CHANGE')?.changes).toEqual([
      { field: 'title', from: 'Точная работа', to: 'Новое' },
    ]);
    expect(
      timeline.filter((e) => e.kind === 'STATUS').map((e) => e.toStatus),
    ).toEqual(['ASSIGNED', 'IN_PROGRESS', 'ON_REVIEW']);
  });

  it('заменяет исполнителя: задача та же, статус ASSIGNED, резерв переходит, на проверке нельзя', async () => {
    const f = await workFixture(t, ops, accountant);
    const next = await projectActor(t, Role.PERFORMER);
    const nextAssignment = await assignProject(ops, f.project.id, next);
    const task = await workTask(f);
    const started = dataOf<WorkTaskView>(
      await f.worker.api
        .post(`/tasks/${task.id}/start`, { version: task.version })
        .expect(200),
    );
    const body = {
      version: started.version,
      assigneeEmployeeId: next.employee.id,
      reason: 'Уволился',
    };
    const missing = await f.owner.api
      .post(`/tasks/${task.id}/reassign-assignee`, body)
      .expect(422);
    expect(errorOf(missing).code).toBe('TASK_ALLOCATION_REQUIRED');
    expect(
      (await allocate(ops, f.project.id, f.item.id, nextAssignment.id, '1.5'))
        .status,
    ).toBe(200);
    await f.worker.api
      .post(`/tasks/${task.id}/reassign-assignee`, body)
      .expect(403);
    const moved = dataOf<WorkTaskView>(
      await f.owner.api
        .post(`/tasks/${task.id}/reassign-assignee`, body)
        .expect(200),
    );
    expect(moved).toMatchObject({
      id: task.id,
      status: 'ASSIGNED',
      assigneeEmployeeId: next.employee.id,
      assignmentId: nextAssignment.id,
    });
    await f.worker.api
      .post(`/tasks/${task.id}/start`, { version: moved.version })
      .expect(404); // прежний исполнитель больше не видит задачу
    const timeline = dataOf<TimelineView[]>(
      await f.owner.api.get(`/tasks/${task.id}/timeline`).expect(200),
    );
    expect(timeline.filter((e) => e.kind === 'STATUS').at(-1)).toMatchObject({
      toStatus: 'ASSIGNED',
      comment: 'Уволился',
    });
    const submitted = await submitTask(next.api, moved);
    const onReview = await f.owner.api
      .post(`/tasks/${task.id}/reassign-assignee`, {
        version: submitted.version,
        assigneeEmployeeId: f.worker.employee.id,
        reason: 'Вернулся',
      })
      .expect(409);
    expect(errorOf(onReview).code).toBe('TASK_REASSIGN_ON_REVIEW');
  });

  it('заменяет исполнителя ещё не начатой задачи: статус прежний, причина в истории', async () => {
    const f = await workFixture(t, ops, accountant);
    const next = await projectActor(t, Role.PERFORMER);
    const assignment = await assignProject(ops, f.project.id, next);
    await allocate(ops, f.project.id, f.item.id, assignment.id, '1.5');
    const task = await workTask(f);
    const moved = dataOf<WorkTaskView>(
      await ops
        .post(`/tasks/${task.id}/reassign-assignee`, {
          version: task.version,
          assigneeEmployeeId: next.employee.id,
          reason: 'Сменил направление',
        })
        .expect(200),
    );
    expect(moved).toMatchObject({
      status: 'ASSIGNED',
      assigneeEmployeeId: next.employee.id,
    });
    const timeline = dataOf<TimelineView[]>(
      await ops.get(`/tasks/${task.id}/timeline`).expect(200),
    );
    expect(timeline.filter((e) => e.kind === 'STATUS').at(-1)).toMatchObject({
      fromStatus: 'ASSIGNED',
      toStatus: 'ASSIGNED',
      comment: 'Сменил направление',
    });
    await submitTask(next.api, moved);
  });

  it('фильтры: мои задачи, статусы, просрочка и сортировка по сроку', async () => {
    const f = await workFixture(t, ops, accountant);
    const late = dataOf<WorkTaskView>(
      await f.owner.api
        .post('/tasks', {
          title: 'Просрочена',
          projectId: f.project.id,
          projectPeriodId: f.project.latestPeriod.id,
          scopeItemId: f.item.id,
          assigneeEmployeeId: f.worker.employee.id,
          plannedVolume: '0.5',
          dueAt: '2026-12-01T10:00:00Z',
        })
        .expect(201),
    );
    const later = dataOf<WorkTaskView>(
      await f.owner.api
        .post('/tasks', {
          title: 'Позже',
          projectId: f.project.id,
          projectPeriodId: f.project.latestPeriod.id,
          scopeItemId: f.item.id,
          assigneeEmployeeId: f.worker.employee.id,
          plannedVolume: '0.5',
          dueAt: '2026-12-10T10:00:00Z',
        })
        .expect(201),
    );
    const ids = async (api: ApiClient, query: string) =>
      dataOf<{ items: WorkTaskView[] }>(
        await api.get(`/tasks?projectId=${f.project.id}&${query}`).expect(200),
      ).items.map((x) => x.id);
    expect(await ids(f.worker.api, 'assignee=me&sort=-dueAt')).toEqual([
      later.id,
      late.id,
    ]);
    expect(await ids(f.owner.api, 'assigner=me&overdue=true')).toEqual([
      late.id,
    ]);
    expect(await ids(f.worker.api, 'assigner=me')).toEqual([]);
    await submitTask(f.worker.api, late);
    expect(await ids(f.owner.api, 'overdue=true')).toEqual([]);
    expect(
      await ids(f.owner.api, 'statuses=ON_REVIEW,ACCEPTED&sort=dueAt'),
    ).toEqual([late.id]);
    await f.owner.api.get(`/tasks?statuses=ON_REVIEW,UNKNOWN`).expect(400);
  });
});
