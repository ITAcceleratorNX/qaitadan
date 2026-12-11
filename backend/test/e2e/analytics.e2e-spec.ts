import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { createRole, loginWithRole } from '../support/role-settings';
import { salesActor } from '../support/sales';
import {
  projectActor,
  signedProject,
  assignProject,
  allocate,
  holdProlongationCall,
} from '../support/projects';
import { type WorkTaskView, submitTask } from '../support/work';

interface Block<T> {
  state: 'OK' | 'NO_DATA' | 'NO_ACCESS';
  data: T | null;
}
interface Overview {
  from: string;
  to: string;
  asOf: string;
  sales: Block<{ newDeals: number; signedContracts: unknown }>;
  projects: Block<{
    active: number;
    items: { projectId: string; amountKzt?: string | null }[];
  }>;
  team: Block<{
    planFact: {
      projectId: string;
      planned: string | null;
      accepted: string;
      remaining: string | null;
      percent: string | null;
      workUnitName: string;
    }[];
  }>;
  finance: Block<{ accruals: unknown; economics: unknown }>;
  prolongation: Block<{
    extended: number;
    notExtended: number;
    upcoming: number;
    ratePct: string | null;
    reasons: { name: string; count: number }[];
  }>;
}

describe('Управленческая аналитика (ТЗ «Пролонгация и аналитика» §5, §7)', () => {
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
  const overview = async (api: ApiClient, query: Record<string, string> = {}) =>
    dataOf<Overview>(
      await api.get('/analytics/overview').query(query).expect(200),
    );

  it('3 продления, 1 непродление, 2 ожидающих → 75 %; фильтр по ответственному сужает выборку', async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const reason = await t.prisma.prolongationRefusalReason.findFirstOrThrow({
      where: { isActive: true },
    });
    const results = [
      'EXTENDED',
      'EXTENDED',
      'EXTENDED',
      'NOT_EXTENDED',
      null,
      null,
    ];
    for (const result of results) {
      const { project } = await signedProject(t, ops, accountant, {
        responsibleUserId: owner.user.id,
      });
      await assignProject(ops, project.id, owner);
      if (!result) continue;
      if (result === 'EXTENDED')
        await holdProlongationCall(owner.api, project.latestPeriod.id);
      await owner.api
        .post(`/project-periods/${project.latestPeriod.id}/prolongation`, {
          version: project.latestPeriod.version,
          result,
          ...(result === 'NOT_EXTENDED'
            ? { refusalReasonId: reason.id, comment: 'Бюджет' }
            : {}),
        })
        .expect(200);
    }
    const mine = await overview(ops, { responsibleUserId: owner.user.id });
    expect(mine.prolongation).toMatchObject({
      state: 'OK',
      data: {
        extended: 3,
        notExtended: 1,
        ratePct: '75.0',
        reasons: [{ name: reason.name, count: 1 }],
      },
    });
    expect(mine.projects.data?.active).toBe(6);
    // Сам ответственный видит свои проекты, но не суммы договоров и не финансы
    const own = await overview(owner.api);
    expect(own.prolongation.data).toMatchObject({
      extended: 3,
      notExtended: 1,
    });
    expect(own.finance.state).toBe('NO_ACCESS');
    expect(own.sales.state).toBe('NO_ACCESS');
    expect(own.projects.data?.items.every((i) => !('amountKzt' in i))).toBe(
      true,
    );
    // Чужой маркетолог не видит ни проектов, ни итогов
    const stranger = await projectActor(t, Role.OPERATIONS_MARKETER);
    const other = await overview(stranger.api);
    expect(other.prolongation.state).toBe('NO_DATA');
    expect(other.projects).toMatchObject({
      state: 'NO_DATA',
      data: { active: 0, items: [] },
    });
    // Период без итогов: доли нет, а не 0 %
    const empty = await overview(ops, {
      responsibleUserId: owner.user.id,
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(empty.prolongation.data).toMatchObject({
      extended: 0,
      notExtended: 0,
      ratePct: null,
    });
  });

  it('план 10 роликов, принято 2 → 20 %, остаток 8; единицы не складываются', async () => {
    const unit = await t.prisma.workUnit.findFirstOrThrow();
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const worker = await projectActor(t, Role.PERFORMER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
      scope: [{ name: 'Ролики', workUnitId: unit.id, volume: '10' }],
    });
    await assignProject(ops, project.id, owner);
    const assignment = await assignProject(ops, project.id, worker);
    const item = project.latestPeriod.items[0];
    if (!item) throw new Error('No scope item');
    expect(
      (await allocate(ops, project.id, item.id, assignment.id, '2')).status,
    ).toBe(200);
    const task = dataOf<WorkTaskView>(
      await owner.api
        .post('/tasks', {
          title: 'Два ролика',
          projectId: project.id,
          projectPeriodId: project.latestPeriod.id,
          scopeItemId: item.id,
          assigneeEmployeeId: worker.employee.id,
          plannedVolume: '2',
        })
        .expect(201),
    );
    const submitted = await submitTask(worker.api, task, '2');
    await owner.api
      .post(`/tasks/${task.id}/accept`, { version: submitted.version })
      .expect(200);
    const view = await overview(ops, { responsibleUserId: owner.user.id });
    const rows = view.team.data?.planFact.filter(
      (r) => r.projectId === project.id,
    );
    expect(rows).toEqual([
      expect.objectContaining({
        planned: '10',
        accepted: '2',
        remaining: '8',
        percent: '20.0',
        workUnitName: unit.name,
      }),
    ]);
  });

  it('права: РОП и исполнитель без обзора; финансы видят начисления без маржи и проектов', async () => {
    for (const role of [Role.SALES_HEAD, Role.PERFORMER]) {
      const actor = await salesActor(t, [role]);
      await actor.api.get('/analytics/overview').expect(403);
    }
    const finance = await overview(accountant);
    expect(finance.finance.state).not.toBe('NO_ACCESS');
    expect(finance.finance.data?.economics).toBeNull();
    expect(finance.projects.state).toBe('NO_ACCESS');
    expect(finance.prolongation.state).toBe('NO_ACCESS');
    const full = await overview(ops);
    expect(full.finance.data?.economics).not.toBeNull();
    expect(full.sales.data?.signedContracts).not.toBeNull();
    await ops
      .get('/analytics/overview')
      .query({ from: '2026-12-10', to: '2026-12-01' })
      .expect(422);
  });

  it('настраиваемая роль только с «Аналитикой» видит обзор, но не источники: доступ не расширяется', async () => {
    const ceo = (await salesActor(t, [Role.CEO])).api;
    const role = await createRole(ceo, {
      grants: [{ resource: 'analytics', level: 'READ', scope: 'ALL' }],
    });
    const reader = (await loginWithRole(t, role.id)).api;
    const view = await overview(reader);
    for (const block of [
      view.sales,
      view.projects,
      view.team,
      view.finance,
      view.prolongation,
    ])
      expect(block).toEqual({ state: 'NO_ACCESS', data: null });
  });
});
