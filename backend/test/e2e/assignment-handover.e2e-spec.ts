import { randomUUID } from 'node:crypto';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type AssignmentView,
  type ProjectView,
  allocate,
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';
import { type WorkTaskView, submitTask } from '../support/work';

interface VolumeRow {
  assignmentId: string;
  allocated: string | null;
  accepted: string;
  reserved: string;
  available: string;
}

/** Два монтажёра и замена исполнителя (ТЗ Production 3.1 §4 и §8). */
describe('Остаток плана при замене (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let reel: string;
  const clock = new SettableClock(new Date('2026-12-01T05:00:00Z'));
  beforeAll(async () => {
    t = await createTestApp({ clock });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    const unit = await t.prisma.workUnit.findFirstOrThrow({
      where: { isActive: true, quantityPrecision: 0, tracksDuration: false },
    });
    reel = unit.id;
  });
  beforeEach(() => {
    clock.set('2026-12-01T05:00:00Z');
  });
  afterAll(async () => {
    await t.close();
  });

  /** 20 роликов: 12 первому монтажёру и 8 второму. */
  const fixture = async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const [first, second, next] = [
      await projectActor(t, Role.PERFORMER),
      await projectActor(t, Role.PERFORMER),
      await projectActor(t, Role.PERFORMER),
    ];
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
      scope: [{ name: 'Ролики', workUnitId: reel, volume: '20' }],
    });
    await assignProject(ops, project.id, owner);
    const a = await assignProject(ops, project.id, first);
    const b = await assignProject(ops, project.id, second);
    const item = project.latestPeriod.items[0];
    if (!item) throw new Error('No scope item');
    const plan = (assignmentId: string, volume: string) =>
      allocate(ops, project.id, item.id, assignmentId, volume);
    expect((await plan(a.id, '12')).status).toBe(200);
    expect((await plan(b.id, '8')).status).toBe(200);
    const task = async (volume: string) =>
      dataOf<WorkTaskView>(
        await owner.api
          .post('/tasks', {
            title: 'Монтаж',
            projectId: project.id,
            projectPeriodId: project.latestPeriod.id,
            scopeItemId: item.id,
            assigneeEmployeeId: first.employee.id,
            plannedVolume: volume,
          })
          .expect(201),
      );
    const accept = async (volume: string) => {
      const created = await task(volume);
      const { version } = await submitTask(first.api, created);
      await owner.api
        .post(`/tasks/${created.id}/accept`, { version })
        .expect(200);
    };
    const volumes = async () =>
      new Map(
        dataOf<VolumeRow[]>(
          await ops.get(`/projects/${project.id}/volumes`).expect(200),
        ).map((row) => [row.assignmentId, row]),
      );
    const replacement = (fields: object = {}) => ({
      version: a.version,
      employeeId: next.employee.id,
      projectRoleId: next.projectRole.id,
      validFrom: '2026-12-16',
      comment: 'Отпуск',
      ...fields,
    });
    const replace = (body: object) =>
      ops.post(`/project-assignments/${a.id}/replace`, body);
    return {
      a,
      b,
      item,
      next,
      project,
      plan,
      task,
      accept,
      volumes,
      replacement,
      replace,
    };
  };
  const handover = (scopeItemId: string, plannedVolume: string) => ({
    handover: [{ scopeItemId, plannedVolume }],
  });

  it('12 и 8 из 20: остаток 0, ещё один ролик и дробная доля отклоняются', async () => {
    const f = await fixture();
    expect((await f.plan(f.a.id, '12')).status).toBe(200);
    expect(await f.volumes()).toHaveProperty('size', 2);
    expect(errorOf(await f.plan(f.a.id, '13')).code).toBe(
      'PROJECT_SCOPE_VOLUME_INVALID',
    );
    expect((await f.plan(f.a.id, '11.5')).status).toBe(422);
    const items = dataOf<{ items: { unallocatedVolume: string }[] }>(
      await ops.get(`/projects/${f.project.id}/scope-items`).expect(200),
    ).items;
    expect(items[0]?.unallocatedVolume).toBe('0');
  });

  it('две одновременные записи не превышают общий объём', async () => {
    const f = await fixture();
    expect((await f.plan(f.a.id, '6')).status).toBe(200);
    const { version } = dataOf<ProjectView>(
      await ops.get(`/projects/${f.project.id}`).expect(200),
    );
    const body = (assignmentId: string, plannedVolume: string) => ({
      version,
      scopeItemId: f.item.id,
      assignmentId,
      plannedVolume,
    });
    const responses = await Promise.all(
      [body(f.a.id, '12'), body(f.b.id, '14')].map((row) =>
        ops.put(`/projects/${f.project.id}/scope-assignments`, row),
      ),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it('принятое и незакрытые задачи остаются у первого, новому — только остаток', async () => {
    const f = await fixture();
    await f.accept('8');
    const open = await f.task('1');
    const over = await f.replace(f.replacement(handover(f.item.id, '4')));
    expect(errorOf(over)).toMatchObject({
      code: 'ASSIGNMENT_HANDOVER_OVER_REMAINDER',
      details: { available: '3' },
    });
    // Отказ не оставил ни закрытого назначения, ни нового
    expect(
      await t.prisma.projectAssignment.count({
        where: { projectId: f.project.id, employeeId: f.next.employee.id },
      }),
    ).toBe(0);
    const after = dataOf<AssignmentView>(
      await f
        .replace(f.replacement(handover(f.item.id, '3')))
        .then((response) => {
          expect(response.status).toBe(200);
          return response;
        }),
    );
    const rows = await f.volumes();
    expect(rows.get(f.a.id)).toMatchObject({
      allocated: '9',
      sharePercent: '45',
      accepted: '8',
      reserved: '1',
    });
    expect(rows.get(after.id)).toMatchObject({
      allocated: '3',
      sharePercent: '15',
      accepted: '0',
      reserved: '0',
      available: '3',
    });
    const closed = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: f.a.id },
    });
    expect(closed).toMatchObject({
      validTo: new Date('2026-12-16'),
      replacedByAssignmentId: after.id,
    });
    expect(
      await t.prisma.task.findUniqueOrThrow({ where: { id: open.id } }),
    ).toMatchObject({ assignmentId: f.a.id });
  });

  it('без передачи новому доступно не больше, чем не принято другими', async () => {
    const f = await fixture();
    await f.accept('9');
    const after = dataOf<AssignmentView>(await f.replace(f.replacement()));
    expect((await f.volumes()).has(after.id)).toBe(false);
    expect(errorOf(await f.plan(after.id, '4')).code).toBe(
      'PROJECT_SCOPE_VOLUME_INVALID',
    );
    expect((await f.plan(after.id, '3')).status).toBe(200);
  });

  it('повтор замены возвращает то же назначение, другое тело — конфликт', async () => {
    const f = await fixture();
    const body = f.replacement({
      ...handover(f.item.id, '12'),
      idempotencyKey: randomUUID(),
    });
    const first = dataOf<AssignmentView>(await f.replace(body));
    expect(dataOf<AssignmentView>(await f.replace(body))).toEqual(first);
    expect((await f.volumes()).get(first.id)?.allocated).toBe('12');
    expect((await f.volumes()).get(f.a.id)?.allocated).toBeNull();
    expect(
      errorOf(await f.replace({ ...body, comment: 'Другая причина' })).code,
    ).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('чужая позиция и повтор позиции в передаче отклоняются', async () => {
    const f = await fixture();
    const other = await fixture();
    expect(
      errorOf(await f.replace(f.replacement(handover(other.item.id, '1'))))
        .code,
    ).toBe('ASSIGNMENT_HANDOVER_OVER_REMAINDER');
    const [row] = handover(f.item.id, '1').handover;
    for (const rows of [[row, row], [null], [{}], 'x'])
      expect((await f.replace(f.replacement({ handover: rows }))).status).toBe(
        400,
      );
  });

  it('повтор назначения и новой версии условий не создаёт вторую запись', async () => {
    const f = await fixture();
    const { version } = dataOf<ProjectView>(
      await ops.get(`/projects/${f.project.id}`).expect(200),
    );
    const member = {
      version,
      employeeId: f.next.employee.id,
      projectRoleId: f.next.projectRole.id,
      idempotencyKey: randomUUID(),
    };
    const path = `/projects/${f.project.id}/assignments`;
    const created = dataOf(await ops.post(path, member).expect(201));
    expect(dataOf(await ops.post(path, member).expect(201))).toEqual(created);

    const terms = `/employees/${f.next.employee.id}/payment-terms`;
    const term = {
      scheme: 'PER_PROJECT',
      perProjectAmount: '80000.00',
      validFrom: '2026-12-01',
      reason: 'Согласовано',
      idempotencyKey: randomUUID(),
    };
    const saved = dataOf<{ id: string }>(await ops.post(terms, term));
    expect(dataOf(await ops.post(terms, term).expect(201))).toEqual(saved);
    const next = {
      ...term,
      perProjectAmount: '90000.00',
      validFrom: '2026-12-16',
      idempotencyKey: randomUUID(),
    };
    const versions = `${terms}/${saved.id}/versions`;
    const second = dataOf(await ops.post(versions, next).expect(201));
    expect(dataOf(await ops.post(versions, next).expect(201))).toEqual(second);
    expect(
      await t.prisma.paymentTerm.count({
        where: { employeeId: f.next.employee.id },
      }),
    ).toBe(2);
  });
});
