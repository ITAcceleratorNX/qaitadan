import { randomUUID } from 'node:crypto';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  allocate,
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';
import { type WorkTaskView, submitTask } from '../support/work';

interface Component {
  component: string;
  readiness: string;
  gaps: string[];
  sourceId: string | null;
  amount: string | null;
  payPercent: object | null;
}
interface Input {
  asOf: string;
  assignment: { id: string };
  recipient: { employeeId: string };
  scope: object[];
  segments: { from: string; to: string; components: Component[] }[];
  readiness: string;
}
interface Payroll {
  readiness: string;
  gaps?: string[];
  payPercent?: object | null;
}

/** Данные для расчёта 3.2 и пометка «Требует уточнения» (ТЗ Production 3.1 §5–6, §8). */
describe('Готовность к расчёту Production (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let reel: string;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-01T05:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    const unit = await t.prisma.workUnit.findFirstOrThrow({
      where: { isActive: true, quantityPrecision: 0, tracksDuration: false },
    });
    reel = unit.id;
  });
  afterAll(async () => {
    await t.close();
  });

  /** Монтажёр: план 12 из 20 роликов, принято 9. */
  const fixture = async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const worker = await projectActor(t, Role.PERFORMER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
      scope: [{ name: 'Ролики', workUnitId: reel, volume: '20' }],
    });
    await assignProject(ops, project.id, owner);
    const assignment = await assignProject(ops, project.id, worker);
    const item = project.latestPeriod.items[0];
    if (!item) throw new Error('No scope item');
    await allocate(ops, project.id, item.id, assignment.id, '12');
    const task = dataOf<WorkTaskView>(
      await owner.api
        .post('/tasks', {
          title: 'Монтаж',
          projectId: project.id,
          projectPeriodId: project.latestPeriod.id,
          scopeItemId: item.id,
          assigneeEmployeeId: worker.employee.id,
          plannedVolume: '9',
        })
        .expect(201),
    );
    const { version } = await submitTask(worker.api, task);
    await owner.api.post(`/tasks/${task.id}/accept`, { version }).expect(200);
    const term = (fields: object) =>
      ops
        .post(`/employees/${worker.employee.id}/payment-terms`, {
          validFrom: '2026-12-01',
          reason: 'Согласовано',
          ...fields,
        })
        .expect(201)
        .then((response) => dataOf<{ id: string }>(response));
    const inputs = async (query = '', api = accountant) =>
      dataOf<{ items: Input[]; total: number }>(
        await api
          .get(
            `/finance/payroll-inputs?directionId=${t.directions.QAITADAN}&projectId=${project.id}${query}`,
          )
          .expect(200),
      ).items;
    const own = async () => {
      const row = (await inputs()).find(
        (input) => input.assignment.id === assignment.id,
      );
      if (!row) throw new Error('No payroll input');
      return row;
    };
    const rate = async () => {
      const { segments } = await own();
      const found = segments[0]?.components.find(
        ({ component }) => component === 'PROJECT_RATE',
      );
      if (!found) throw new Error('No project rate');
      return found;
    };
    const team = async (api: ApiClient) => {
      const { items } = dataOf<{ items: { id: string; payroll: Payroll }[] }>(
        await api.get(`/projects/${project.id}/assignments`).expect(200),
      );
      return items.find(({ id }) => id === assignment.id)?.payroll;
    };
    return {
      owner,
      worker,
      project,
      assignment,
      item,
      term,
      inputs,
      own,
      rate,
      team,
    };
  };

  it('пример ТЗ: план 12 из 20, принято 9, источник процента не выбран', async () => {
    const f = await fixture();
    const { id } = await f.term({
      scheme: 'PER_PROJECT',
      perProjectAmount: '80000.00',
      payPercentSource: null,
    });
    const row = await f.own();
    expect(row).toMatchObject({
      asOf: '2026-12-01',
      readiness: 'NEEDS_CLARIFICATION',
      period: { id: f.project.latestPeriod.id },
      recipient: { employeeId: f.worker.employee.id, isOrganization: false },
      scope: [
        {
          scopeItemId: f.item.id,
          contractPlan: '20',
          personalPlan: '12',
          accepted: '9',
          reserved: '0',
          sharePercent: '60',
          completionPercent: '75',
        },
      ],
      percentChoice: null,
    });
    expect(await f.rate()).toEqual({
      component: 'PROJECT_RATE',
      readiness: 'NEEDS_CLARIFICATION',
      gaps: ['PAY_PERCENT_SOURCE_NOT_SET'],
      sourceId: id,
      amount: '80000.00',
      payPercent: {
        readiness: 'NEEDS_CLARIFICATION',
        reason: 'PAY_PERCENT_SOURCE_NOT_SET',
        source: null,
        measured: null,
      },
    });

    // Пропуск исправлен в назначении — готовность обновилась
    const { version } = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: f.assignment.id },
    });
    await ops
      .put(`/project-assignments/${f.assignment.id}/pay-percent`, {
        version,
        projectPeriodId: f.project.latestPeriod.id,
        source: 'PLAN_COMPLETION',
        reason: 'Согласовано',
        idempotencyKey: randomUUID(),
      })
      .expect(200);
    expect(await f.rate()).toMatchObject({
      readiness: 'READY',
      payPercent: { measured: '75', payable: '75' },
    });
    expect((await f.own()).readiness).toBe('READY');
  });

  it('не задано, согласованный ноль и «не применяется» различаются', async () => {
    const f = await fixture();
    expect(await f.rate()).toMatchObject({
      gaps: ['RATE_NOT_AGREED'],
      amount: null,
      sourceId: null,
    });
    await f.term({ scheme: 'PER_PROJECT', perProjectAmount: '0.00' });
    const [segment] = (await f.own()).segments;
    expect(
      segment?.components.map(({ component, readiness, amount }) => [
        component,
        readiness,
        amount,
      ]),
    ).toEqual([
      ['SALARY', 'NOT_APPLICABLE', null],
      ['PROJECT_RATE', 'READY', '0.00'],
      ['PER_UNIT', 'NOT_APPLICABLE', null],
    ]);
  });

  it('новая версия с 16-го — второй отрезок, первый не меняется', async () => {
    const f = await fixture();
    const first = await f.term({
      scheme: 'PER_PROJECT',
      perProjectAmount: '80000.00',
    });
    const second = await f.term({
      scheme: 'PER_PROJECT',
      perProjectAmount: '90000.00',
      validFrom: '2026-12-16',
    });
    const { version } = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: f.assignment.id },
    });
    await ops
      .put(`/project-assignments/${f.assignment.id}/payment-term`, {
        version,
        paymentTermId: second.id,
        validFrom: '2026-12-16',
        reason: 'Новая ставка',
      })
      .expect(200);
    const { segments } = await f.own();
    expect(
      segments.map(({ from, to, components }) => [
        from,
        to,
        components[1]?.sourceId,
        components[1]?.amount,
      ]),
    ).toEqual([
      ['2026-12-01', '2026-12-15', first.id, '80000.00'],
      ['2026-12-16', '2026-12-31', second.id, '90000.00'],
    ]);
  });

  it('команда и загрузка: без права на условия видна только сама неполнота', async () => {
    const f = await fixture();
    const reasons = ['RATE_NOT_AGREED'];
    expect(await f.team(ops)).toMatchObject({
      readiness: 'NEEDS_CLARIFICATION',
      gaps: reasons,
    });
    expect(await f.team(f.owner.api)).toEqual({
      periodId: f.project.latestPeriod.id,
      readiness: 'NEEDS_CLARIFICATION',
    });
    const unclear = async () =>
      dataOf<{ items: { employeeId: string; payrollReadiness: string }[] }>(
        await ops
          .get('/workload?needsClarification=true&limit=100')
          .expect(200),
      ).items.filter(({ employeeId }) => employeeId === f.worker.employee.id);
    expect(await unclear()).toMatchObject([
      { payrollReadiness: 'NEEDS_CLARIFICATION' },
    ]);
    await f.term({ scheme: 'PER_PROJECT', perProjectAmount: '80000.00' });
    expect(await unclear()).toEqual([]);
    const { projects } = dataOf<{ projects: { payrollReadiness: string }[] }>(
      await ops.get(`/workload/employees/${f.worker.employee.id}`).expect(200),
    );
    expect(projects).toMatchObject([{ payrollReadiness: 'READY' }]);
    await ops.get('/workload?needsClarification=yes').expect(400);
  });

  it('один оклад на две роли; комиссия без базы не готова', async () => {
    const f = await fixture();
    const second = await signedProject(t, ops, accountant);
    await assignProject(ops, second.project.id, f.worker);
    const salary = await f.term({ scheme: 'FIXED', fixedAmount: '300000.00' });
    const manager = await projectActor(t, Role.PERFORMER);
    await ops
      .post(`/employees/${manager.employee.id}/payment-terms`, {
        scheme: 'COMMISSION',
        commissionPercent: '5',
        commissionOnProlongation: false,
        validFrom: '2026-12-01',
        reason: 'Согласовано',
      })
      .expect(201);
    const { items } = dataOf<{
      items: {
        recipient: { employeeId: string };
        components: Component[];
        readiness: string;
      }[];
    }>(
      await accountant
        .get(
          `/finance/payroll-inputs/employees?directionId=${t.directions.QAITADAN}&limit=100`,
        )
        .expect(200),
    );
    const of = (employeeId: string) =>
      items.filter(({ recipient }) => recipient.employeeId === employeeId);
    expect(of(f.worker.employee.id)).toMatchObject([
      {
        readiness: 'READY',
        components: [
          { component: 'SALARY', sourceId: salary.id, amount: '300000.00' },
          { component: 'COMMISSION', readiness: 'NOT_APPLICABLE' },
        ],
      },
    ]);
    expect(of(manager.employee.id)).toMatchObject([
      {
        readiness: 'NEEDS_CLARIFICATION',
        components: [
          { component: 'SALARY', readiness: 'NOT_APPLICABLE' },
          {
            component: 'COMMISSION',
            gaps: ['COMMISSION_BASE_NOT_SET', 'COMMISSION_EVENT_NOT_SET'],
          },
        ],
      },
    ]);
    // В участии — только ссылка на оклад, без суммы
    expect((await f.own()).segments[0]?.components[0]).toMatchObject({
      component: 'SALARY',
      sourceId: salary.id,
      amount: null,
    });
  });

  it('отменённое назначение исчезает из будущих периодов, история остаётся', async () => {
    const f = await fixture();
    expect(await f.inputs('&date=2027-01-15')).toEqual([]);
    expect(await f.inputs('&readiness=READY')).toEqual([]);
    const { version } = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: f.assignment.id },
    });
    await ops
      .post(`/project-assignments/${f.assignment.id}/end`, {
        version,
        endsOn: '2026-12-11',
        comment: 'Уходит',
      })
      .expect(200);
    expect((await f.own()).segments).toMatchObject([
      { from: '2026-12-01', to: '2026-12-10' },
    ]);
  });

  it('чужое направление, проект и роль не раскрывают данные', async () => {
    const f = await fixture();
    const adwave = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    const at = (directionId: string, projectId: string) =>
      `/finance/payroll-inputs?directionId=${directionId}&projectId=${projectId}`;
    expect(
      dataOf<{ items: Input[] }>(
        await accountant
          .get(at(t.directions.QAITADAN, adwave.project.id))
          .expect(200),
      ).items,
    ).toEqual([]);
    await accountant
      .get(at(t.directions.ADWAVE, adwave.project.id))
      .expect(422);
    for (const { api } of [f.owner, f.worker])
      await api.get(at(t.directions.QAITADAN, f.project.id)).expect(403);
  });
});
