import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import { projectActor } from '../support/projects';
import {
  workFixture,
  workTask,
  submitTask,
  type WorkFixture,
} from '../support/work';

interface NormView {
  metric: string;
  workUnitId: string | null;
  actual?: string;
  planned?: string;
  accepted?: string;
  completionPercent?: string | null;
  status: string;
}
interface EmployeeWorkloadView {
  activeProjects: number;
  status: string;
  projects: {
    projectId: string;
    linked: boolean;
    period: { id: string } | null;
    items: {
      scopeItemId: string;
      allocated: string | null;
      accepted: string;
      reserved: string;
      executionRemainder: string | null;
      completionPercent: string | null;
    }[];
  }[];
  units: NormView[];
  norms: NormView[];
}
interface BasisView {
  acceptanceId: string;
  quantity: string;
  durations: number[];
  assignmentId: string | null;
  paymentTermId: string | null;
  rateStatus: string;
}

describe('Загрузка сотрудников и основания начислений (ADR-28 D4, D5)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let f: WorkFixture;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    f = await workFixture(t, ops, accountant);
    const task = await workTask(f);
    const submitted = await submitTask(f.worker.api, task, '1');
    await f.owner.api
      .post(`/tasks/${task.id}/accept`, { version: submitted.version })
      .expect(200);
    await f.owner.api
      .post('/tasks', {
        title: 'В работе',
        projectId: f.project.id,
        projectPeriodId: f.project.latestPeriod.id,
        scopeItemId: f.item.id,
        assigneeEmployeeId: f.worker.employee.id,
        plannedVolume: '0.5',
      })
      .expect(201);
  });
  afterAll(async () => {
    await t.close();
  });

  it('карточка сотрудника: проект, период, план, факт, резерв, остаток и процент по единице', async () => {
    const view = dataOf<EmployeeWorkloadView>(
      await ops
        .get(`/workload/employees/${f.worker.employee.id}?date=2026-12-02`)
        .expect(200),
    );
    expect(view.activeProjects).toBe(1);
    const [project] = view.projects;
    expect(project?.projectId).toBe(f.project.id);
    expect(project?.period?.id).toBe(f.project.latestPeriod.id);
    expect(project?.items).toEqual([
      expect.objectContaining({
        scopeItemId: f.item.id,
        allocated: '2',
        accepted: '1',
        reserved: '0.5',
        executionRemainder: '1',
        completionPercent: '50',
      }),
    ]);
    expect(view.units).toEqual([
      expect.objectContaining({
        metric: 'UNITS_PER_MONTH',
        planned: '2',
        accepted: '1',
        completionPercent: '50',
      }),
    ]);
    expect(view.norms.every((n) => n.metric === 'MAX_ACTIVE_PROJECTS')).toBe(
      true,
    );
  });

  it('сравнение с нормативом проектов: ниже диапазона — UNDER_NORM в карточке и в списке', async () => {
    const assignment = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: f.assignment.id },
      include: { projectRole: true },
    });
    const specializationId = assignment.projectRole.specializationId;
    if (!specializationId) throw new Error('Role without specialization');
    const project = await t.prisma.project.findUniqueOrThrow({
      where: { id: f.project.id },
    });
    await t.prisma.capacityNorm.create({
      data: {
        employeeId: f.worker.employee.id,
        specializationId,
        directionId: project.directionId,
        metric: 'MAX_ACTIVE_PROJECTS',
        context: 'EMPLOYEE',
        minValue: '2',
        maxValue: '3',
        validFrom: new Date('2026-01-01'),
      },
    });
    const view = dataOf<EmployeeWorkloadView>(
      await ops.get(`/workload/employees/${f.worker.employee.id}`).expect(200),
    );
    expect(view.norms).toEqual([
      expect.objectContaining({ actual: '1', status: 'UNDER_NORM' }),
    ]);
    expect(view.status).toBe('UNDER_NORM');
    const summary = dataOf<{
      items: { employeeId: string; activeProjects: number; status: string }[];
    }>(
      await ops
        .get(`/workload?directionId=${project.directionId}&limit=100`)
        .expect(200),
    );
    expect(
      summary.items.find((i) => i.employeeId === f.worker.employee.id),
    ).toMatchObject({ activeProjects: 1, status: 'UNDER_NORM' });
  });

  it('тимлид видит загрузку своего сотрудника, а чужой проект — без ссылки', async () => {
    const lead = await projectActor(t, Role.TEAM_LEAD, {
      directionId: f.project.directionId,
    });
    await t.prisma.employee.update({
      where: { id: f.worker.employee.id },
      data: { managerUserId: lead.user.id },
    });
    const own = dataOf<EmployeeWorkloadView>(
      await lead.api
        .get(`/workload/employees/${f.worker.employee.id}`)
        .expect(200),
    );
    expect(own.projects.map((p) => [p.projectId, p.linked])).toEqual([
      [f.project.id, false],
    ]);
    await lead.api.get(`/projects/${f.project.id}`).expect(404);
    const all = dataOf<EmployeeWorkloadView>(
      await ops.get(`/workload/employees/${f.worker.employee.id}`).expect(200),
    );
    expect(all.projects.map((p) => p.linked)).toEqual([true]);
  });

  it('исполнитель видит только свою загрузку', async () => {
    await f.worker.api
      .get(`/workload/employees/${f.worker.employee.id}`)
      .expect(200);
    await f.worker.api
      .get(`/workload/employees/${f.owner.employee.id}`)
      .expect(404);
    const own = dataOf<{ items: { employeeId: string }[] }>(
      await f.worker.api.get('/workload').expect(200),
    );
    expect(own.items.map((i) => i.employeeId)).toEqual([f.worker.employee.id]);
  });

  it('основание начисления: количество и снимок условий, без сумм; без условий — «Не согласована»', async () => {
    const bases = dataOf<{ items: BasisView[] }>(
      await accountant
        .get(`/accrual-bases?projectId=${f.project.id}`)
        .expect(200),
    );
    const assignment = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: f.assignment.id },
    });
    expect(bases.items).toEqual([
      expect.objectContaining({
        quantity: '1',
        durations: [],
        assignmentId: f.assignment.id,
        paymentTermId: assignment.paymentTermId,
        rateStatus: assignment.paymentTermId ? 'AGREED' : 'NOT_AGREED',
      }),
    ]);
    expect(JSON.stringify(bases.items)).not.toMatch(/amount|rate"/i);
    await f.worker.api.get('/accrual-bases').expect(403);
  });
});
