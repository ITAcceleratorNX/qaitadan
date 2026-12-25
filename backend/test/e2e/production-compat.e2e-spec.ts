import { randomUUID } from 'node:crypto';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type AssignmentView,
  allocate,
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';

/** Таблицы денег и AdWave: этап 3.1 их только не трогает (ТЗ Production 3.1 §8). */
const MONEY_TABLES = [
  'accruals',
  'accrual_periods',
  'admin_expense_items',
  'economics_calculations',
  'economics_fot_lines',
  'expenses',
  'invoices',
  'payment_schedule_items',
  'payments',
  'reporting_periods',
];

interface Input {
  recipient: { employeeId: string; category: string; isOrganization: boolean };
  assignment: { id: string };
  readiness: string;
  segments: {
    components: {
      component: string;
      readiness: string;
      gaps: string[];
      amount: string | null;
      payPercent: object | null;
    }[];
  }[];
}

/** Production 3.1 рядом с тем, что уже работает: AdWave, деньги, внешние исполнители. */
describe('Совместимость Production 3.1 (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let financier: ApiClient;
  let reel: string;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-02T05:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    financier = (await salesActor(t, [Role.FINANCIER])).api;
    const unit = await t.prisma.workUnit.findFirstOrThrow({
      where: { isActive: true, quantityPrecision: 0, tracksDuration: false },
    });
    reel = unit.id;
  });
  afterAll(async () => {
    await t.close();
  });

  const production = async () => {
    const { project } = await signedProject(t, ops, accountant, {
      scope: [{ name: 'Ролики', workUnitId: reel, volume: '20' }],
    });
    const [item] = project.latestPeriod.items;
    if (!item) throw new Error('No scope item');
    return { project, item };
  };
  const versionOf = async (id: string) =>
    (await t.prisma.projectAssignment.findUniqueOrThrow({ where: { id } }))
      .version;
  const addTerm = async (employeeId: string, fields: object) =>
    dataOf<{ id: string }>(
      await ops
        .post(`/employees/${employeeId}/payment-terms`, {
          scheme: 'PER_PROJECT',
          perProjectAmount: '80000.00',
          validFrom: '2026-12-01',
          reason: 'Согласовано',
          ...fields,
        })
        .expect(201),
    );
  const percent = async (
    assignmentId: string,
    periodId: string,
    body: object,
  ) =>
    ops
      .put(`/project-assignments/${assignmentId}/pay-percent`, {
        version: await versionOf(assignmentId),
        projectPeriodId: periodId,
        reason: 'Согласовано',
        idempotencyKey: randomUUID(),
        ...body,
      })
      .expect(200);
  const inputOf = async (projectId: string, assignmentId: string) => {
    const { items } = dataOf<{ items: Input[] }>(
      await accountant
        .get(
          `/finance/payroll-inputs?directionId=${t.directions.QAITADAN}&projectId=${projectId}`,
        )
        .expect(200),
    );
    const input = items.find(
      ({ assignment }) => assignment.id === assignmentId,
    );
    if (!input) throw new Error('No payroll input');
    return input;
  };
  const projectRate = ({ segments }: Input) =>
    segments[0]?.components.find(
      ({ component }) => component === 'PROJECT_RATE',
    );

  /** Содержимое таблиц, а не число строк: видно и правку существующей записи. */
  const contents = async () => {
    const adwave = await t.prisma.$queryRaw<{ name: string }[]>`
      SELECT table_name AS name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name LIKE 'adwave_%'`;
    const tables = [...MONEY_TABLES, ...adwave.map(({ name }) => name)];
    const rows = await Promise.all(
      tables.map(async (table) => {
        const [row] = await t.prisma.$queryRawUnsafe<
          { rows: number; hash: string | null }[]
        >(
          `SELECT count(*)::int AS rows, md5(string_agg(t::text, '|' ORDER BY t::text)) AS hash FROM "${table}" t`,
        );
        return [table, row] as const;
      }),
    );
    return Object.fromEntries(rows);
  };

  it('настройка Production не создаёт финансовых строк и не меняет AdWave', async () => {
    // Один человек работает в обоих направлениях: его условия Production не должны задеть AdWave
    const adwave = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    const both = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: 'TARGETOLOGIST',
    });
    await assignProject(ops, adwave.project.id, both);
    const smm = await projectActor(t, Role.PERFORMER);
    const { specializationId } = smm.projectRole;
    if (!specializationId) throw new Error('No specialization');
    await t.prisma.employee.update({
      where: { id: both.employee.id },
      data: {
        directions: { create: { directionId: t.directions.QAITADAN } },
        specializations: { create: { specializationId } },
      },
    });
    const { project, item } = await production();
    const run = dataOf<{ id: string }>(
      await financier
        .post('/adwave-payroll/runs', {
          month: '2026-12-01',
          idempotencyKey: randomUUID(),
        })
        .expect(201),
    );
    const adwaveMonth = async () =>
      dataOf<object>(
        await financier.get('/adwave-payroll/months/2026-12-01').expect(200),
      );
    const before = { tables: await contents(), month: await adwaveMonth() };
    expect(before.tables.adwave_payroll_runs).toMatchObject({ rows: 1 });
    expect(JSON.stringify(before.month)).toContain(run.id);

    const periodId = project.latestPeriod.id;
    const assignment = await assignProject(ops, project.id, {
      ...both,
      projectRole: smm.projectRole,
    });
    await addTerm(both.employee.id, {
      directionId: t.directions.QAITADAN,
      payPercentSource: null,
    });
    const next = await addTerm(both.employee.id, {
      directionId: t.directions.QAITADAN,
      perProjectAmount: '90000.00',
      validFrom: '2026-12-16',
    });
    expect(
      (await allocate(ops, project.id, item.id, assignment.id, '12')).status,
    ).toBe(200);
    await ops
      .put(`/project-assignments/${assignment.id}/payment-term`, {
        version: await versionOf(assignment.id),
        paymentTermId: next.id,
        validFrom: '2026-12-16',
        reason: 'Новая ставка',
      })
      .expect(200);
    await percent(assignment.id, periodId, { source: 'MANUAL', percent: '60' });
    await ops
      .post(`/project-assignments/${assignment.id}/replace`, {
        version: await versionOf(assignment.id),
        employeeId: smm.employee.id,
        projectRoleId: smm.projectRole.id,
        validFrom: '2026-12-20',
        comment: 'Отпуск',
        handover: [{ scopeItemId: item.id, plannedVolume: '12' }],
        idempotencyKey: randomUUID(),
      })
      .expect(200);
    await inputOf(project.id, assignment.id);

    expect(await contents()).toEqual(before.tables);
    expect(await adwaveMonth()).toEqual(before.month);
  });

  it('внешний исполнитель без учётной записи; ручную ставку меняет только тот, кому можно', async () => {
    const { project } = await production();
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    await assignProject(ops, project.id, owner);
    const partner = await projectActor(t, Role.PERFORMER, {
      projectRoleCode: 'VIDEOGRAPHER',
    });
    await t.prisma.employee.update({
      where: { id: partner.employee.id },
      data: { userId: null, category: 'FREELANCER', isOrganization: true },
    });
    const assignment: AssignmentView = await assignProject(
      ops,
      project.id,
      partner,
    );
    const manual = {
      scheme: 'MANUAL',
      comment: 'По счёту подрядчика',
      validFrom: '2026-12-01',
      reason: 'Договор подряда',
    };
    const path = `/employees/${partner.employee.id}/payment-terms`;
    await owner.api.post(path, manual).expect(403);
    await ops.post(path, manual).expect(201);
    expect(await inputOf(project.id, assignment.id)).toMatchObject({
      recipient: {
        employeeId: partner.employee.id,
        category: 'FREELANCER',
        isOrganization: true,
      },
    });
  });

  it('факт 125 % хранится без обрезки; без правила превышения оплата не определена', async () => {
    const { project } = await production();
    const worker = await projectActor(t, Role.PERFORMER);
    const assignment = await assignProject(ops, project.id, worker);
    const periodId = project.latestPeriod.id;
    await addTerm(worker.employee.id, {
      payPercentSource: 'MANUAL',
      overLimitRule: null,
    });
    await percent(assignment.id, periodId, { source: null });
    expect(projectRate(await inputOf(project.id, assignment.id))).toMatchObject(
      { readiness: 'NEEDS_CLARIFICATION', gaps: ['PAY_PERCENT_NOT_SET'] },
    );
    await percent(assignment.id, periodId, {
      source: 'MANUAL',
      percent: '125',
    });
    expect(projectRate(await inputOf(project.id, assignment.id))).toMatchObject(
      {
        readiness: 'NEEDS_CLARIFICATION',
        gaps: ['OVER_LIMIT_RULE_NOT_SET'],
        amount: '80000.00',
        payPercent: { source: 'MANUAL', measured: '125' },
      },
    );
  });
});
