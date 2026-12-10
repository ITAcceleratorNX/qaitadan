import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type ProjectView,
  projectActor,
  signedProject,
  assignProject,
} from '../support/projects';

interface LifecycleView extends ProjectView {
  teamConfirmedAt: string | null;
  rules: { requiresStrategySession: boolean };
  complexity: {
    levelId: string | null;
    name: string | null;
    comment: string | null;
    assessedById: string | null;
  };
  team?: { count: number; members: { employeeId: string }[] };
}
interface ChangeView {
  entityType: string;
  actorName: string | null;
  changes: {
    field: string;
    from: string | null;
    to: string | null;
    toLabel?: string | null;
  }[];
}
interface EventView {
  id: string;
  version: number;
}

/** ADR-27: жизненный цикл, оценка сложности, утверждение состава и журнал проекта. */
describe('Проекты: жизненный цикл, сложность и журнал', () => {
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
  const ok = <T extends { status: number; body: unknown }>(res: T): T => {
    expect({ status: res.status, body: res.body }).toMatchObject({
      status: 200,
    });
    return res;
  };
  const read = async (id: string, api = ops) =>
    dataOf<LifecycleView>(await api.get(`/projects/${id}`).expect(200));
  const setStatus = async (id: string, status: string) => {
    const current = await read(id);
    return ops.post(`/projects/${id}/status`, {
      version: current.version,
      status,
    });
  };
  const confirm = async (id: string) => {
    const current = await read(id);
    return ops.post(`/projects/${id}/team/confirm`, {
      version: current.version,
    });
  };

  it('Qaitadan: формирование команды → подготовка после утверждения состава → в работу только после стратсессии', async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
    });
    expect(project.status).toBe('TEAM_FORMING');
    const started = await read(project.id);
    expect(started.rules.requiresStrategySession).toBe(true);
    expect(started.teamConfirmedAt).toBeNull();

    expect(errorOf(await setStatus(project.id, 'ACTIVE')).code).toBe(
      'PROJECT_TEAM_NOT_CONFIRMED',
    );
    expect(errorOf(await confirm(project.id)).code).toBe('PROJECT_TEAM_EMPTY');

    await assignProject(ops, project.id, owner);
    const confirmed = dataOf<LifecycleView>(ok(await confirm(project.id)));
    expect(confirmed.status).toBe('PREPARATION');
    expect(confirmed.teamConfirmedAt).not.toBeNull();
    expect(confirmed.team?.count).toBe(1);

    expect(errorOf(await setStatus(project.id, 'ACTIVE')).code).toBe(
      'PROJECT_STRATEGY_SESSION_REQUIRED',
    );
    const event = dataOf<EventView>(
      await owner.api
        .post('/events', {
          title: 'Стратсессия',
          startsAt: '2026-12-10T14:00:00+05:00',
          endsAt: '2026-12-10T15:00:00+05:00',
          projectId: project.id,
        })
        .expect(201),
    );
    const approved = dataOf<EventView>(
      await ceo
        .post(`/events/${event.id}/approve`, { version: event.version })
        .expect(200),
    );
    await owner.api
      .post(`/events/${event.id}/complete`, { version: approved.version })
      .expect(200);

    ok(await setStatus(project.id, 'ACTIVE'));
    const done = dataOf<LifecycleView>(
      ok(await setStatus(project.id, 'COMPLETED')),
    );
    expect(done.status).toBe('COMPLETED');
  });

  it('Adwave: без стратсессии — подготовки нет, в работу сразу после ответственного и состава', async () => {
    const lead = await projectActor(t, Role.TEAM_LEAD, {
      directionId: t.directions.ADWAVE,
    });
    const { project } = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
      responsibleUserId: lead.user.id,
    });
    await assignProject(ops, project.id, lead);
    const confirmed = dataOf<LifecycleView>(ok(await confirm(project.id)));
    expect(confirmed.status).toBe('TEAM_FORMING');
    expect(confirmed.rules.requiresStrategySession).toBe(false);
    expect(errorOf(await setStatus(project.id, 'PREPARATION')).code).toBe(
      'PROJECT_STATUS_INVALID',
    );
    ok(await setStatus(project.id, 'ACTIVE'));
  });

  it('в подготовку переходит сам, когда последним условием стал ответственный', async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const { project } = await signedProject(t, ops, accountant);
    await assignProject(ops, project.id, owner);
    const confirmed = dataOf<LifecycleView>(ok(await confirm(project.id)));
    expect(confirmed.status).toBe('TEAM_FORMING');
    const changed = dataOf<LifecycleView>(
      await ops
        .patch(`/projects/${project.id}`, {
          version: confirmed.version,
          responsibleUserId: owner.user.id,
        })
        .expect(200),
    );
    expect(changed.status).toBe('PREPARATION');
  });

  it('оценка сложности: шкала направления, комментарий, «Не определена» и история', async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
    });
    await assignProject(ops, project.id, owner);
    const levels = await t.prisma.projectComplexityLevel.findMany({
      orderBy: { level: 'asc' },
    });
    const own = levels.filter((l) => l.directionId === t.directions.QAITADAN);
    const foreign = levels.find((l) => l.directionId === t.directions.ADWAVE);
    expect(own.map((l) => l.name)).toEqual(['Низкая', 'Средняя', 'Высокая']);

    const before = await read(project.id);
    expect(before.complexity).toMatchObject({ levelId: null, name: null });
    const failed = await ops
      .put(`/projects/${project.id}/complexity`, {
        version: before.version,
        complexityLevelId: foreign?.id,
      })
      .expect(422);
    expect(errorOf(failed).code).toBe('PROJECT_COMPLEXITY_INVALID');

    const assessed = dataOf<LifecycleView>(
      await ops
        .put(`/projects/${project.id}/complexity`, {
          version: before.version,
          complexityLevelId: own[1]?.id,
          comment: '  B2B, требовательный клиент  ',
        })
        .expect(200),
    );
    expect(assessed.complexity).toMatchObject({
      name: 'Средняя',
      comment: 'B2B, требовательный клиент',
    });
    expect(assessed.complexity.assessedById).not.toBeNull();
    await owner.api
      .put(`/projects/${project.id}/complexity`, {
        version: assessed.version,
        complexityLevelId: own[2]?.id,
      })
      .expect(403);

    const reset = dataOf<LifecycleView>(
      await ops
        .put(`/projects/${project.id}/complexity`, {
          version: assessed.version,
          complexityLevelId: null,
          comment: 'без уровня комментарий не сохраняется',
        })
        .expect(200),
    );
    expect(reset.complexity).toMatchObject({
      levelId: null,
      name: null,
      comment: null,
      assessedById: null,
    });

    const history = dataOf<{ items: ChangeView[] }>(
      await ops.get(`/projects/${project.id}/history`).expect(200),
    ).items;
    const levelsSet = history
      .flatMap((e) => e.changes)
      .filter((c) => c.field === 'complexityLevelId');
    expect(levelsSet.map((c) => c.toLabel ?? null)).toEqual([null, 'Средняя']);
    expect(history.some((e) => e.entityType === 'ProjectAssignment')).toBe(
      true,
    );
    const fields = history.flatMap((e) => e.changes.map((c) => c.field));
    for (const closed of ['unitPrice', 'totalPrice', 'amount', 'items'])
      expect(fields).not.toContain(closed);
  });

  it('журнал виден только в области проекта; реестр фильтруется по ответственному и показывает состав', async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
    });
    await assignProject(ops, project.id, owner);
    const stranger = await projectActor(t, Role.OPERATIONS_MARKETER);
    await stranger.api.get(`/projects/${project.id}/history`).expect(404);
    await owner.api.get(`/projects/${project.id}/history`).expect(200);

    const page = dataOf<{ items: LifecycleView[] }>(
      await ops.get(`/projects?responsibleUserId=${owner.user.id}`).expect(200),
    );
    expect(page.items.map((p) => p.id)).toEqual([project.id]);
    expect(page.items[0]?.team).toMatchObject({
      count: 1,
      members: [{ employeeId: owner.employee.id }],
    });

    // Варианты фильтра «Ответственный»: только из проектов, видимых полностью
    const responsibles = async (api: typeof ops) =>
      dataOf<{ id: string; fullName: string }[]>(
        await api.get('/project-responsibles').expect(200),
      ).map(({ id }) => id);
    expect(await responsibles(ops)).toContain(owner.user.id);
    expect(await responsibles(owner.api)).toContain(owner.user.id);
    expect(await responsibles(stranger.api)).not.toContain(owner.user.id);
    // Бухгалтер видит проект только ссылкой: имён ответственных не получает
    expect(await responsibles(accountant)).toEqual([]);
  });
});
