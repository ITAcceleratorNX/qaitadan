import { FixedClock } from '../../src/platform/time/clock';
import { adwaveNovember, NOV, type Actor } from '../support/adwave-statements';
import { type TestApp, createTestApp } from '../support/app';
import { calculationSetup } from '../support/calculations';
import { type ApiClient, dataOf } from '../support/http';
import {
  type StatementStand,
  statementStand,
} from '../support/payroll-statements';
import { projectActor } from '../support/projects';
import { createRole, loginWithRole } from '../support/role-settings';
import { Role } from '../support/roles';
import { downloadWorkbook } from '../support/workbook';

const BASE = '/analytics/consolidated-finance/accruals';
const MONTH = `month=${NOV}`;

type Amounts = Record<
  | 'salary'
  | 'variable'
  | 'adjustments'
  | 'incoming'
  | 'future'
  | 'payable'
  | 'projectAmount',
  string | null
>;
interface Total {
  value: string | null;
  included: number;
  total: number;
}
interface Group {
  total: ({ recipients: number } & Record<string, Total>) | null;
  directions: ({ directionId: string; recipients: number } & Record<
    string,
    Total
  >)[];
}
interface Summary {
  version: string;
  canExport: boolean;
  preliminary: boolean;
  statementMissing: boolean;
  conflicts: number;
  directions: {
    id: string;
    kind: string;
    statement: { id: string; status: string; revision: number } | null;
  }[];
  employees: Group;
  partners: Group;
}
interface Row extends Amounts {
  employeeId: string;
  state: string;
  conflicts: string[];
  directions: (Amounts & {
    directionId: string;
    salaryPlace: string;
    accrued: string | null;
  })[];
}
interface Recipient extends Row {
  detailed: boolean;
  lines: {
    key: string;
    directionId: string;
    section: string;
    component: string;
    amount: string | null;
    projectId: string | null;
  }[];
}

/** ТЗ 4.1 §5: сотрудник двух направлений — одна строка, общий оклад — один раз. */
describe('Сводные начисления AdWave и Production (e2e)', () => {
  let t: TestApp;
  let aw: Awaited<ReturnType<typeof adwaveNovember>>;
  let pr: StatementStand;
  let exporter: ApiClient;
  let worker: Actor;
  let first: string;
  let partner: Actor;
  let adwaveStatement: string;
  let productionStatement: string;

  const summary = async (query = '', as: ApiClient = exporter) =>
    dataOf<Summary>(
      await as.get(`${BASE}/summary?${MONTH}${query}`).expect(200),
    );
  const rows = async (query = '', as: ApiClient = exporter) =>
    dataOf<{ items: Row[]; meta: { total: number } }>(
      await as
        .get(
          `${BASE}?${MONTH}&limit=50&version=${(await summary(query.replace(/&group=\w+/, ''), as)).version}${query}`,
        )
        .expect(200),
    );
  const rowOf = async (query = '', as: ApiClient = exporter) =>
    (await rows(query, as)).items.find(
      (r) => r.employeeId === worker.employee.id,
    );
  const recipient = async (as: ApiClient = exporter, query = '') =>
    dataOf<Recipient>(
      await as
        .get(
          `${BASE}/${worker.employee.id}?${MONTH}&version=${(await summary(query, as)).version}${query}`,
        )
        .expect(200),
    );
  const adwavePayable = async () => {
    const head = dataOf<{ version: string }>(
      await aw.financier
        .get(`/analytics/adwave-finance/accruals/summary?${MONTH}`)
        .expect(200),
    );
    const { items } = dataOf<{
      items: { employeeId: string; payable: string | null }[];
    }>(
      await aw.financier
        .get(
          `/analytics/adwave-finance/accruals?${MONTH}&version=${head.version}`,
        )
        .expect(200),
    );
    return items.find((r) => r.employeeId === worker.employee.id)?.payable;
  };
  const login = async (grants: object[]) =>
    (await loginWithRole(t, (await createRole(aw.ceo, { grants })).id)).api;
  const ANALYTICS = { resource: 'analytics', level: 'READ', scope: 'ALL' };
  const ACCRUALS = { resource: 'accruals', level: 'READ', scope: 'ALL' };
  const BASIS = { ...ACCRUALS, level: 'BASIS' };

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    await calculationSetup(t);
    aw = await adwaveNovember(t);
    pr = await statementStand(t);
    exporter = await login([
      ANALYTICS,
      BASIS,
      { resource: 'accrual_export', level: 'ALLOWED', scope: 'ALL' },
    ]);

    // Таргетолог AdWave выходит и в Production: оклад 300 000 и два проекта
    const { projectRole } = await pr.person();
    if (!projectRole.specializationId) throw new Error('No specialization');
    await t.prisma.employee.update({
      where: { id: aw.target.employee.id },
      data: {
        directions: { create: { directionId: pr.directionId } },
        specializations: {
          create: { specializationId: projectRole.specializationId },
        },
      },
    });
    worker = { ...aw.target, projectRole };
    const project = async () => {
      const created = await pr.project();
      await pr.movePeriod(created, NOV, '2026-11-30');
      return created;
    };
    await pr.term(worker, {
      scheme: 'FIXED',
      fixedAmount: '300000.00',
      validFrom: NOV,
    });
    const ids = [];
    for (const perProjectAmount of ['70000.00', '50000.00']) {
      const created = await project();
      const { id } = await pr.join(created, worker, undefined, NOV);
      await pr.agree(worker, id, { perProjectAmount, validFrom: NOV });
      ids.push(created.id);
    }
    first = ids[0] ?? '';
    partner = await projectActor(t, Role.PERFORMER);
    const studio = await pr.join(await project(), partner, undefined, NOV);
    await pr.agree(partner, studio.id, {
      perProjectAmount: '40000.00',
      validFrom: NOV,
    });
    await t.prisma.employee.update({
      where: { id: partner.employee.id },
      data: { category: 'FREELANCER', userId: null },
    });
    adwaveStatement = dataOf<{ id: string }>(
      await aw.financier
        .post('/adwave-payroll/statements', { month: NOV })
        .expect(201),
    ).id;
    productionStatement = (await pr.compose(NOV)).id;
  });
  afterAll(async () => {
    await t.close();
  });

  it('пока ведомость оклада не выбрана — причина, а не догадка', async () => {
    const row = await rowOf();
    expect(row).toMatchObject({
      conflicts: ['SALARY_UNDECIDED'],
      payable: null,
      state: 'NEEDS_REVIEW',
    });
    const report = await summary();
    expect(report.conflicts).toBe(1);
    const payable = report.employees.total?.payable;
    expect(payable?.included).toBeLessThan(payable?.total ?? 0);
  });

  it('оклад закреплён за Production: выплата — сумма двух ведомостей', async () => {
    await pr.ops
      .post(`/employees/${worker.employee.id}/salary-directions`, {
        expectedVersion: null,
        directionId: pr.directionId,
        effectiveMonth: NOV,
        reason: 'Основная работа',
      })
      .expect(201);
    await pr.compose(NOV);
    const adwave = await adwavePayable();
    expect(Number(adwave)).toBeGreaterThan(0);
    const row = await rowOf();
    expect(row).toMatchObject({ salary: '300000.00', conflicts: [] });
    expect(row?.directions.map((d) => [d.payable, d.salaryPlace])).toEqual(
      expect.arrayContaining([
        [adwave, 'ELSEWHERE'],
        ['420000.00', 'HERE'],
      ]),
    );
    expect(row?.directions.find((d) => d.salaryPlace === 'HERE')?.accrued).toBe(
      '420000.00',
    );
    const { lines, detailed } = await recipient();
    expect(detailed).toBe(true);
    const paid = lines
      .filter((l) => ['CURRENT', 'INCOMING'].includes(l.section))
      .reduce((s, l) => s + Number(l.amount), 0);
    expect(Number(row?.payable)).toBeCloseTo(paid, 1);
    expect(paid - 420000).toBeCloseTo(Number(adwave), 0);
    expect(lines.filter((l) => l.component === 'SALARY')).toHaveLength(1);
  });

  it('партнёр 40 000 — отдельно; итог сотрудников от него не зависит', async () => {
    const report = await summary();
    expect(report.partners.total).toMatchObject({
      recipients: 1,
      payable: { value: '40000.00', included: 1, total: 1 },
    });
    const employees = await rows();
    const sum = employees.items.reduce((s, r) => s + Number(r.payable), 0);
    expect(Number(report.employees.total?.payable?.value)).toBeCloseTo(sum, 1);
    expect(
      employees.items.some((r) => r.employeeId === partner.employee.id),
    ).toBe(false);
    expect(
      (await rows('&group=PARTNER')).items.map((r) => r.employeeId),
    ).toEqual([partner.employee.id]);
  });

  it('отбор по первому проекту: 70 000, выплата месяца не раскрыта', async () => {
    const query = `&projectId=${first}`;
    expect(await rowOf(query)).toMatchObject({
      projectAmount: '70000.00',
      salary: null,
      payable: null,
    });
    const card = await recipient(exporter, query);
    expect(card.lines.every((l) => l.projectId === first)).toBe(true);
    expect(JSON.stringify(card)).not.toContain('300000');
  });

  it('две ведомости: версии видны, до утверждения итог предварительный', async () => {
    const before = await summary();
    expect(before).toMatchObject({
      preliminary: true,
      statementMissing: false,
    });
    expect(before.directions.map((d) => d.statement?.id).sort()).toEqual(
      [adwaveStatement, productionStatement].sort(),
    );
    const amount = before.employees.total?.payable?.value;
    await pr.move(productionStatement, 'submit', 'approve', 'close');
    const after = await summary();
    expect(after.version).not.toBe(before.version);
    expect(after.preliminary).toBe(true);
    expect(after.employees.total?.payable?.value).toBe(amount);
    // Закрытая версия не меняется от новых условий
    await t.prisma.accrual.updateMany({
      where: { employeeId: worker.employee.id, kind: 'BONUS' },
      data: { comment: 'после закрытия' },
    });
    expect((await rowOf())?.directions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ payable: '420000.00' }),
      ]),
    );
  });

  it('права: без оснований AdWave направление закрыто целиком', async () => {
    const reader = await login([ANALYTICS, ACCRUALS]);
    const report = await summary('', reader);
    expect(report.directions.map((d) => d.id)).toEqual([pr.directionId]);
    expect(report.employees.total).toBeNull();
    expect(JSON.stringify(report)).not.toContain(adwaveStatement);
    const own = await rowOf('', reader);
    expect(own).toMatchObject({ payable: '420000.00', conflicts: [] });
    expect(await recipient(reader)).toMatchObject({
      detailed: false,
      lines: [],
    });
    expect((await summary('', aw.ceo)).directions).toHaveLength(2);
    const analyst = await login([ANALYTICS]);
    await analyst.get(`${BASE}/summary?${MONTH}`).expect(403);
    await aw.target.api.get(`${BASE}/summary?${MONTH}`).expect(403);
  });

  it('Excel: все получатели, расшифровка с ключами, партнёры отдельно', async () => {
    const { version, employees } = await summary();
    const book = await downloadWorkbook(
      exporter,
      `${BASE}/export?${MONTH}&version=${version}`,
    );
    expect(book.names).toEqual(
      expect.arrayContaining(['Свод', 'Начисления', 'Партнёры', 'Расшифровка']),
    );
    for (const { employeeId } of (await rows()).items)
      expect(book.sheet('Начисления')).toContain(employeeId);
    expect(book.sheet('Свод')).toContain(
      `<v>${employees.total?.payable?.value ?? ''}</v>`,
    );
    for (const { key } of (await recipient()).lines)
      expect(book.sheet('Расшифровка')).toContain(key);
    expect(book.sheet('Партнёры')).toContain(partner.employee.id);
  });

  it('право на выгрузку отозвано: прежняя ссылка файла не отдаёт', async () => {
    const temporary = await createRole(aw.ceo, {
      grants: [
        ANALYTICS,
        BASIS,
        { resource: 'accrual_export', level: 'ALLOWED', scope: 'ALL' },
      ],
    });
    const { api } = await loginWithRole(t, temporary.id);
    const { version } = await summary('', api);
    const link = `${BASE}/export?${MONTH}&version=${version}`;
    await api.get(link).expect(200);
    await t.prisma.roleGrant.deleteMany({
      where: { roleId: temporary.id, resource: 'accrual_export' },
    });
    await api.get(link).expect(403);
  });
});
