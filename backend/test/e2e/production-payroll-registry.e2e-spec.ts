import { randomUUID } from 'node:crypto';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf } from '../support/http';
import {
  type PayrollRunView,
  type PayrollStand,
  DECEMBER,
  RUNS,
  payrollStand,
} from '../support/production-payroll';
import { createRole, loginWithRole } from '../support/role-settings';
import { Role } from '../support/roles';
import { salesActor } from '../support/sales';

interface Recipient {
  employeeId: string;
  recipientType: string;
  isSalaryShared: boolean;
  salary: string;
  projectRate: string;
  adjustments: string;
  variable: string;
  total: string;
  needsClarification: number;
  isComplete: boolean;
  previousTotal: string | null;
  change: string | null;
}
interface Group {
  recipientCount: number;
  salary: string;
  variable: string;
  total: string;
}
interface Totals {
  isCurrent: boolean;
  isComplete: boolean;
  employees: Group;
  partners: Group;
  total: string;
  previousTotal: string | null;
  change: string | null;
  excluded: number;
  needsClarification: number;
}
interface Line {
  key: string;
  kind: string;
  state: string;
  amount: string | null;
  gaps: string[];
  accrualId: string | null;
  accrualStatus: string | null;
  accrualVersion: number | null;
  project: { id: string } | null;
  assignment: { id: string; roleName: string } | null;
  term: { id: string; version: number } | null;
  task: { id: string } | null;
  basis: {
    rate: string | null;
    quantity: string | null;
    percent: { measured: string | null; payable: string | null } | null;
    volumes: { plan: string | null; accepted: string }[];
  };
  previous: { versionNo: number; amount: string | null } | null;
  change: string | null;
  links: Record<'projectId' | 'taskId' | 'termsEmployeeId', string | null>;
}
interface Page<T> {
  items: T[];
  meta: { total: number };
}
type Actor = Awaited<ReturnType<PayrollStand['person']>>;

/** ТЗ Production 3.2 §6–8: реестр, итоги, расшифровка и права на них. */
describe('Реестр начислений Production (e2e)', () => {
  let t: TestApp;
  let s: PayrollStand;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-01T05:00:00Z')),
    });
    s = await payrollStand(t);
  });
  afterAll(async () => {
    await t.close();
  });

  const read = async <T>(
    runId: string,
    path: string,
    query: Record<string, string> = {},
    api: ApiClient = s.financier.api,
  ) =>
    dataOf<T>(
      await api
        .get(`${RUNS}/${runId}/${path}?${new URLSearchParams(query)}`)
        .expect(200),
    );
  const recipient = async (
    runId: string,
    { employee }: Actor,
    query: Record<string, string> = {},
  ) => {
    const { items } = await read<Page<Recipient>>(runId, 'recipients', {
      employeeId: employee.id,
      ...query,
    });
    return items[0];
  };
  const lines = async (
    runId: string,
    { employee }: Actor,
    query: Record<string, string> = {},
    api = s.financier.api,
  ) =>
    (
      await read<Page<Line>>(
        runId,
        'lines',
        { employeeId: employee.id, ...query },
        api,
      )
    ).items;
  const perProject = (worker: Actor, amount: string, fields: object = {}) =>
    s.term(worker, {
      scheme: 'PER_PROJECT',
      perProjectAmount: amount,
      ...fields,
    });

  const choose = async (assignmentId: string, paymentTermId: string) => {
    const { version } = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: assignmentId },
    });
    await s.ops
      .put(`/project-assignments/${assignmentId}/payment-term`, {
        version,
        paymentTermId,
        validFrom: DECEMBER,
        reason: 'Согласовано',
      })
      .expect(200);
  };

  it('оклад и два проекта: 420 000 ₸, по проекту — только его ставка', async () => {
    const worker = await s.person();
    await s.term(worker, { scheme: 'FIXED', fixedAmount: '300000.00' });
    const [first, second] = [await s.project(), await s.project()];
    const base = await perProject(worker, '70000.00');
    const assignment = await s.join(first, worker);
    const other = await s.join(second, worker);
    const own = await perProject(worker, '50000.00', {
      assignmentId: other.id,
    });
    // Подходят и оклад, и ставка: какие условия у назначения, выбирает человек
    await choose(assignment.id, base);
    await choose(other.id, own);
    await t.prisma.employeeDirection.create({
      data: {
        employeeId: worker.employee.id,
        directionId: t.directions.ADWAVE,
      },
    });

    const { id } = await s.calculate();
    expect(await recipient(id, worker)).toMatchObject({
      salary: '300000.00',
      projectRate: '120000.00',
      variable: '120000.00',
      total: '420000.00',
      isSalaryShared: true,
      isComplete: true,
      previousTotal: null,
    });
    expect(await recipient(id, worker, { projectId: first.id })).toMatchObject({
      salary: '0.00',
      total: '70000.00',
    });
    const found = await lines(id, worker);
    expect(found.map(({ kind, amount }) => [kind, amount])).toEqual(
      expect.arrayContaining([
        ['SALARY', '300000.00'],
        ['PROJECT_RATE', '70000.00'],
        ['PROJECT_RATE', '50000.00'],
      ]),
    );
    expect(found.find(({ project }) => project?.id === first.id)).toMatchObject(
      { assignment: { id: assignment.id }, term: { id: base } },
    );
    // Оклад — одно начисление, сколько бы направлений у сотрудника ни было
    expect(
      await t.prisma.accrual.count({
        where: { employeeId: worker.employee.id, kind: 'SALARY' },
      }),
    ).toBe(1);
  });

  it('два монтажёра: 12 и 8 роликов из 20, принято 9 и 8 — 140 000 ₸ по проекту', async () => {
    const project = await s.project();
    const [first, second] = [await s.person(), await s.person()];
    for (const [worker, plan, done] of [
      [first, '12', '9'],
      [second, '8', '8'],
    ] as const) {
      await perProject(worker, '80000.00', {
        payPercentSource: 'PLAN_COMPLETION',
      });
      await s.join(project, worker, plan);
      await s.accept(project, worker, done);
    }
    const before = await s.calculate();
    const query = { projectId: project.id };
    expect(await read<Totals>(before.id, 'totals', query)).toMatchObject({
      isCurrent: true,
      isComplete: true,
      // Третий — ответственный на окладе: участие отдельно не оплачивается
      employees: { recipientCount: 3, salary: '0.00', total: '140000.00' },
      excluded: 1,
      partners: { recipientCount: 0, total: '0.00' },
      total: '140000.00',
    });
    const [line] = await lines(before.id, first);
    expect(line).toMatchObject({
      amount: '60000.00',
      basis: {
        rate: '80000.00',
        percent: { measured: '75', payable: '75' },
        volumes: [{ plan: '12', accepted: '9' }],
      },
    });

    // Пример объяснения из ТЗ §7: ещё один ролик — +6 666,67 ₸
    await s.accept(project, first, '1');
    const after = await s.calculate();
    expect(await lines(after.id, first)).toEqual([
      expect.objectContaining({
        key: line?.key,
        accrualId: line?.accrualId,
        // Версия начисления — для правки поверх того, что видно на экране
        accrualVersion: (line?.accrualVersion ?? 0) + 1,
        amount: '66666.67',
        change: '6666.67',
        previous: {
          versionNo: before.versionNo,
          state: 'CALCULATED',
          amount: '60000.00',
        },
      }),
    ]);
    expect(await recipient(after.id, first)).toMatchObject({
      previousTotal: '60000.00',
      change: '6666.67',
    });
    // Прежняя версия открывается по своему ID и осталась прежней
    expect(await read<Totals>(before.id, 'totals', query)).toMatchObject({
      isCurrent: false,
      total: '140000.00',
    });
    expect(await read<Totals>(after.id, 'totals', query)).toMatchObject({
      total: '146666.67',
      previousTotal: '140000.00',
      change: '6666.67',
    });
  });

  it('партнёр: 45 000 − 5 000 = 40 000 ₸ отдельным итогом', async () => {
    const project = await s.project();
    const partner = await s.person();
    await t.prisma.employee.update({
      where: { id: partner.employee.id },
      data: { userId: null, category: 'FREELANCER' },
    });
    await perProject(partner, '45000.00');
    await s.join(project, partner);
    const first = await s.calculate();
    const before = await read<Totals>(first.id, 'totals');
    const [source] = await lines(first.id, partner);
    await (
      await s.adjuster()
    )
      .post('/finance/production-payroll/adjustments', {
        directionId: s.directionId,
        month: DECEMBER,
        employeeId: partner.employee.id,
        accrualId: source?.accrualId,
        amount: '-5000',
        reason: 'Согласовано с партнёром',
        idempotencyKey: randomUUID(),
      })
      .expect(201);
    const { id } = await s.calculate();
    expect(await recipient(id, partner)).toMatchObject({
      recipientType: 'PARTNER',
      projectRate: '45000.00',
      adjustments: '-5000.00',
      total: '40000.00',
    });
    const after = await read<Totals>(id, 'totals');
    expect(after.partners).toMatchObject({
      recipientCount: 1,
      total: '40000.00',
    });
    expect(after.employees).toEqual(before.employees);
    expect(
      (
        await read<Page<Recipient>>(id, 'recipients', {
          recipientType: 'PARTNER',
        })
      ).items.map(({ employeeId }) => employeeId),
    ).toEqual([partner.employee.id]);
  });

  it('пропуск: сумма неполная, фильтр находит причину, итог равен сумме страниц', async () => {
    const project = await s.project();
    const worker = await s.person();
    await perProject(worker, '80000.00', { payPercentSource: 'MANUAL' });
    await s.join(project, worker);
    const { id } = await s.calculate();
    const state = 'NEEDS_CLARIFICATION';
    const found = await read<Page<Recipient>>(id, 'recipients', { state });
    expect(found.items).toEqual([
      expect.objectContaining({
        employeeId: worker.employee.id,
        total: '0.00',
        needsClarification: 1,
        isComplete: false,
      }),
    ]);
    expect(await lines(id, worker, { state })).toEqual([
      expect.objectContaining({
        amount: null,
        gaps: ['PAY_PERCENT_NOT_SET'],
      }),
    ]);
    expect(await read<Totals>(id, 'totals', { state })).toMatchObject({
      isComplete: false,
      needsClarification: 1,
      excluded: 1,
      previousTotal: null,
    });

    const totals = await read<Totals>(id, 'totals');
    const rows: Recipient[] = [];
    for (let page = 1; ; page++) {
      const { items, meta } = await read<Page<Recipient>>(id, 'recipients', {
        page: String(page),
        limit: '3',
      });
      rows.push(...items);
      if (page * 3 >= meta.total) {
        expect(rows).toHaveLength(meta.total);
        break;
      }
    }
    expect(new Set(rows.map(({ employeeId }) => employeeId)).size).toBe(
      rows.length,
    );
    const cents = rows.reduce(
      (sum, { total }) => sum + Math.round(Number(total) * 100),
      0,
    );
    expect((cents / 100).toFixed(2)).toBe(totals.total);
  });

  it('основание исчезло: строка прежней версии видна среди исключённых', async () => {
    const project = await s.project();
    const worker = await s.person();
    await perProject(worker, '50000.00');
    await s.join(project, worker);
    const before = await s.calculate();
    const [line] = await lines(before.id, worker);
    await s.movePeriod(project, '2027-02-01', '2027-02-28');
    const { id } = await s.calculate();
    expect(await lines(id, worker)).toEqual([]);
    expect(await lines(id, worker, { removed: 'true' })).toEqual([
      expect.objectContaining({ key: line?.key, amount: '50000.00' }),
    ]);
  });

  it('фильтры, версии и списки выбора', async () => {
    const { id } = await s.calculate();
    const versions = dataOf<Page<PayrollRunView>>(
      await s.financier.api
        .get(`${RUNS}?directionId=${s.directionId}&month=${DECEMBER}&limit=2`)
        .expect(200),
    );
    expect(versions.items[0]?.id).toBe(id);
    expect(versions.items[1]?.status).toBe('SUPERSEDED');
    const options = await read<{
      projects: { id: string }[];
      recipients: { id: string }[];
    }>(id, 'options');
    const { meta } = await read<Page<Recipient>>(id, 'recipients');
    expect(options.recipients).toHaveLength(meta.total);
    expect(options.projects.length).toBeGreaterThan(0);
    // «%» — обычный символ, а не маска
    expect(
      (await read<Page<Recipient>>(id, 'recipients', { q: '%' })).items,
    ).toEqual([]);
    for (const query of ['state=PAID', 'projectId=1', 'diverges=yes'])
      await s.financier.api
        .get(`${RUNS}/${id}/recipients?${query}`)
        .expect(400);
  });

  it('права: суммы без оснований, ссылки — по доступу, чужая версия — 404', async () => {
    const project = await s.project();
    const worker = await s.person();
    await s.term(worker, {
      scheme: 'PER_UNIT',
      unitRate: '5000.00',
      workUnitId: s.unit.id,
    });
    await s.join(project, worker, '2');
    const task = await s.accept(project, worker, '2');
    const { id } = await s.calculate();
    const role = async (...grants: object[]) => {
      const ceo = (await salesActor(t, [Role.CEO])).api;
      return (await loginWithRole(t, (await createRole(ceo, { grants })).id))
        .api;
    };
    const reader = await role({
      resource: 'accruals',
      level: 'READ',
      scope: 'ALL',
    });
    expect(
      (await read<Page<Recipient>>(id, 'recipients', {}, reader)).meta.total,
    ).toBeGreaterThan(0);
    await reader.get(`${RUNS}/${id}/lines`).expect(403);

    const analyst = await role({
      resource: 'accruals',
      level: 'BASIS',
      scope: 'ALL',
    });
    const [closed] = await lines(id, worker, {}, analyst);
    expect(closed).toMatchObject({
      amount: '10000.00',
      basis: { rate: '5000.00', quantity: '2' },
      links: { projectId: null, taskId: null, termsEmployeeId: null },
    });
    const [open] = await lines(id, worker, {}, s.ops);
    expect(open?.links).toEqual({
      projectId: project.id,
      taskId: task.id,
      termsEmployeeId: worker.employee.id,
    });

    // Исполнителю виден только свой заработок в профиле, а не реестр направления
    for (const path of ['', '/recipients', '/totals', '/options'])
      await worker.api.get(`${RUNS}/${id}${path}`).expect(404);
    await worker.api.get(`${RUNS}/${id}/lines`).expect(403);
    // Ведение проекта оклады команды не открывает
    await project.owner.api.get(`${RUNS}/${id}/recipients`).expect(403);
    await s.financier.api.get(`${RUNS}/${randomUUID()}/totals`).expect(404);
  });
});
