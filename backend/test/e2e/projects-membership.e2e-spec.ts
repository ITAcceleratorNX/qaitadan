import { Role } from '../support/roles';
import { Clock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type ProjectView,
  type PeriodView,
  projectActor,
  signedProject,
  assignProject,
  holdProlongationCall,
} from '../support/projects';
class CalendarClock extends Clock {
  private value = new Date('2026-12-02T18:59:59Z');
  now() {
    return this.value;
  }
  set(value: string) {
    this.value = new Date(value);
  }
}
describe('Проекты: бизнес-дата участия и конкурентные решения', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  const clock = new CalendarClock();
  beforeAll(async () => {
    t = await createTestApp({ clock });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  beforeEach(() => {
    clock.set('2026-12-02T18:59:59Z');
  });
  afterAll(async () => {
    await t.close();
  });
  it('срок назначения действует по Asia/Almaty и закрывается в исключительную дату', async () => {
    const { project, client, contract } = await signedProject(
      t,
      ops,
      accountant,
    );
    const worker = await projectActor(t, Role.PERFORMER);
    await ops
      .post(`/projects/${project.id}/assignments`, {
        version: project.version,
        employeeId: worker.employee.id,
        projectRoleId: worker.projectRole.id,
        validFrom: '2026-12-03',
        validTo: '2026-12-04',
      })
      .expect(201);
    await worker.api.get(`/projects/${project.id}`).expect(404);
    clock.set('2026-12-02T19:00:00Z');
    await worker.api.get(`/projects/${project.id}`).expect(200);
    await worker.api.get(`/clients/${client.id}`).expect(200);
    await worker.api.get(`/contracts/${contract.id}`).expect(200);
    clock.set('2026-12-03T19:00:00Z');
    await worker.api.get(`/projects/${project.id}`).expect(404);
    await worker.api.get(`/clients/${client.id}`).expect(404);
    await worker.api.get(`/contracts/${contract.id}`).expect(404);
    await worker.api.get('/auth/me').expect(200);
  });
  it('параллельные решения продлевают период ровно один раз', async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
    });
    await assignProject(ops, project.id, owner);
    await holdProlongationCall(owner.api, project.latestPeriod.id);
    const results = await Promise.all(
      [1, 2].map(() =>
        owner.api.post(
          `/project-periods/${project.latestPeriod.id}/prolongation`,
          { version: 1, result: 'EXTENDED' },
        ),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await t.prisma.projectPeriod.count({ where: { projectId: project.id } }),
    ).toBe(2);
    const won = results.find((r) => r.status === 200);
    if (!won) throw new Error('No result');
    const next = dataOf<{ nextPeriod: PeriodView }>(won);
    expect(next.nextPeriod.startsOn).toBe('2027-01-01');
  });
  it('API не связывает объём с назначением другого проекта и полностью откатывает ошибку', async () => {
    const a = await signedProject(t, ops, accountant);
    const b = await signedProject(t, ops, accountant);
    const worker = await projectActor(t, Role.PERFORMER);
    const assignment = await assignProject(ops, b.project.id, worker);
    const item = a.project.latestPeriod.items[0];
    if (!item) throw new Error('No item');
    const before = dataOf<ProjectView>(
      await ops.get(`/projects/${a.project.id}`).expect(200),
    );
    const audit = await t.prisma.auditLog.count();
    await ops
      .put(`/projects/${a.project.id}/scope-assignments`, {
        version: before.version,
        scopeItemId: item.id,
        assignmentId: assignment.id,
        plannedVolume: '1',
      })
      .expect(422);
    expect(
      dataOf<ProjectView>(
        await ops.get(`/projects/${a.project.id}`).expect(200),
      ).version,
    ).toBe(before.version);
    expect(await t.prisma.auditLog.count()).toBe(audit);
  });
  it('новое направление использует правила распределения из данных', async () => {
    const ownerRole = await t.prisma.projectRole.findUniqueOrThrow({
      where: { code: 'TEAM_LEAD' },
    });
    const direction = dataOf<{ id: string }>(
      await ops
        .post('/references/directions', {
          code: 'PROJECT_THIRD',
          name: 'Третье направление проектов',
          color: '#123456',
          contractNumberPrefix: 'P3',
          requiresStrategySession: false,
          teamAssignmentMode: 'TEAM_LEADS',
          prolongationOwnerRoleId: ownerRole.id,
          prolongationLeadDays: 7,
        })
        .expect(201),
    );
    const { project } = await signedProject(t, ops, accountant, {
      directionId: direction.id,
    });
    const lead = await projectActor(t, Role.TEAM_LEAD, {
      directionId: direction.id,
    });
    const target = await projectActor(t, Role.PERFORMER, {
      directionId: direction.id,
      projectRoleCode: 'TARGETOLOGIST',
      managerUserId: lead.user.id,
    });
    expect(project.latestPeriod.prolongationDueOn).toBe('2026-12-24');
    const handed = dataOf<ProjectView>(
      await ops
        .post(`/projects/${project.id}/handover`, { version: project.version })
        .expect(200),
    );
    await lead.api
      .post(`/projects/${project.id}/target-assignments`, {
        version: handed.version,
        employeeId: target.employee.id,
        projectRoleId: target.projectRole.id,
      })
      .expect(201);
    await lead.api.get(`/projects/${project.id}`).expect(200);
  });
});
