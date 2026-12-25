import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { createPaymentTerm } from '../support/factories';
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
import {
  type AcceptanceView,
  type WorkTaskView,
  submitTask,
} from '../support/work';

/**
 * ADR-39: обычные условия оплаты в AdWave не действуют, а в его проектах — только роли,
 * которым он платит. Раньше такие суммы молча не попадали ни в один расчёт.
 */
describe('Обычные условия оплаты и AdWave (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let project: ProjectView;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  // Доли участия в проекте — не больше 100 %, поэтому проект у каждого теста свой
  beforeEach(async () => {
    ({ project } = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    }));
  });
  afterAll(async () => {
    await t.close();
  });

  const member = (projectRoleCode: string) =>
    projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode,
    });
  const assign = async (actor: Awaited<ReturnType<typeof member>>) => {
    const { version } = dataOf<ProjectView>(
      await ops.get(`/projects/${project.id}`).expect(200),
    );
    return ops.post(`/projects/${project.id}/assignments`, {
      version,
      employeeId: actor.employee.id,
      projectRoleId: actor.projectRole.id,
      validFrom: '2026-12-02',
    });
  };
  const addTerm = (employeeId: string, fields: object = {}) =>
    ops.post(`/employees/${employeeId}/payment-terms`, {
      scheme: 'PER_PROJECT',
      perProjectAmount: '180000',
      validFrom: '2026-12-01',
      reason: 'Согласовано',
      ...fields,
    });

  it('дизайнера в проект AdWave не назначить и не предложить; таргетолога — можно', async () => {
    const designer = await member('DESIGNER');
    const refused = await assign(designer);
    expect(refused.status).toBe(422);
    expect(errorOf(refused).code).toBe('ADWAVE_ROLE_NOT_ALLOWED');
    const candidates = async (roleId: string) =>
      dataOf<{ items: unknown[] }>(
        await ops
          .get(`/projects/${project.id}/candidates?projectRoleId=${roleId}`)
          .expect(200),
      ).items;
    expect(await candidates(designer.projectRole.id)).toEqual([]);

    const target = await member('TARGETOLOGIST');
    expect(await candidates(target.projectRole.id)).not.toEqual([]);
    expect((await assign(target)).status).toBe(201);
  });

  it('сотруднику только AdWave обычные условия не задать, а прежние не продлить', async () => {
    const { employee } = await member('TARGETOLOGIST');
    for (const fields of [
      {},
      { scheme: 'FIXED', perProjectAmount: null, fixedAmount: '220000' },
    ]) {
      const refused = await addTerm(employee.id, fields);
      expect(refused.status).toBe(422);
      expect(errorOf(refused).code).toBe('ADWAVE_TERMS_ONLY');
    }
    const old = await createPaymentTerm(t.prisma, employee.id, {
      validFrom: new Date('2026-01-01'),
    });
    const next = await ops.post(
      `/employees/${employee.id}/payment-terms/${old.id}/versions`,
      {
        scheme: 'FIXED',
        fixedAmount: '230000',
        validFrom: '2026-12-01',
        reason: 'Индексация',
      },
    );
    expect(errorOf(next).code).toBe('ADWAVE_TERMS_ONLY');
  });

  it('оба направления: условия — для Qaitadan, в проекте AdWave не закрепляются', async () => {
    const actor = await member('TARGETOLOGIST');
    const { id } = actor.employee;
    await t.prisma.employeeDirection.create({
      data: { employeeId: id, directionId: t.directions.QAITADAN },
    });
    const foreign = await addTerm(id, { directionId: t.directions.ADWAVE });
    expect(errorOf(foreign).code).toBe('ADWAVE_TERMS_ONLY');
    const term = dataOf<{ id: string }>(await addTerm(id).expect(201));

    const { id: assignmentId, version } = dataOf<AssignmentView>(
      await assign(actor),
    );
    expect(
      await t.prisma.projectAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
        select: { paymentTermId: true },
      }),
    ).toEqual({ paymentTermId: null });
    const pinned = await ops.put(
      `/project-assignments/${assignmentId}/payment-term`,
      { version, paymentTermId: term.id, reason: 'Согласовано' },
    );
    expect(errorOf(pinned).code).toBe('ADWAVE_TERMS_ONLY');
    const individual = await addTerm(id, {
      assignmentId,
      validFrom: '2026-12-02',
    });
    expect(errorOf(individual).code).toBe('ADWAVE_TERMS_ONLY');
  });

  it('принятая работа в проекте AdWave не создаёт сдельного начисления', async () => {
    const actor = await member('TARGETOLOGIST');
    const assignment = await assignProject(ops, project.id, actor);
    const [item] = project.latestPeriod.items;
    if (!item) throw new Error('No scope item');
    await allocate(ops, project.id, item.id, assignment.id, '1');
    const task = dataOf<WorkTaskView>(
      await ops
        .post('/tasks', {
          title: 'Запустить кампанию',
          projectId: project.id,
          projectPeriodId: project.latestPeriod.id,
          scopeItemId: item.id,
          assigneeEmployeeId: actor.employee.id,
          plannedVolume: '1',
        })
        .expect(201),
    );
    expect(task.workUnitId).not.toBeNull();
    const done = await submitTask(actor.api, task);
    const acceptance = dataOf<AcceptanceView>(
      await ops
        .post(`/tasks/${task.id}/accept`, { version: done.version })
        .expect(200),
    );
    expect(
      await t.prisma.accrual.count({
        where: { taskAcceptanceId: acceptance.id },
      }),
    ).toBe(0);
  });
});
