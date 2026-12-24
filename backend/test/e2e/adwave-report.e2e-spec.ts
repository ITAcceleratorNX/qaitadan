import { strFromU8, unzipSync } from 'fflate';
import { AdwavePayrollRefresher } from '../../src/modules/finance';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { createRole, loginWithRole } from '../support/role-settings';
import { calculationSetup } from '../support/calculations';
import { DEC, EIGHT, NOV, adwaveNovember } from '../support/adwave-statements';

interface Total {
  value: string | null;
  included: number;
  total: number;
}
interface Projects {
  version: string;
  state: string;
  periods: number;
  incomplete: number;
  canExport: boolean;
  totals: Record<string, Total>;
  comparison: Record<string, { included: number; deviation: string | null }>;
}
interface Accruals {
  version: string;
  state: string;
  employees: number;
  canExport: boolean;
  statement: { status: string; revision: number } | null;
  confirmed: string;
  salary: string | null;
  preliminary: string;
  incoming: string;
  future: string;
  payable: string | null;
  projectAmount: string | null;
}
interface Row {
  projectPeriodId: string;
  fact: Record<string, string | null>;
  reasons: { code: string }[];
}
interface AccrualRow {
  employeeId: string;
  salary: string | null;
  payable: string | null;
}
interface Page<T> {
  items: T[];
  meta: { total: number };
}

const BASE = '/analytics/adwave-finance';
const RANGE = `from=${NOV}&to=2027-01-31`;

/** ТЗ 2.7: отчёт читает готовые показатели 2.2–2.6 и сходится с ними. */
describe('AdWave 2.7: финансовый отчёт', () => {
  let t: TestApp;
  let s: Awaited<ReturnType<typeof adwaveNovember>>;
  let periodId: string;
  let secondId: string;
  let exporter: ApiClient;
  let november: string;
  const drain = () => t.app.get(AdwavePayrollRefresher).drain();
  const projects = async (as = s.ceo, query = RANGE) =>
    dataOf<Projects>(
      await as.get(`${BASE}/projects/summary?${query}`).expect(200),
    );
  const accruals = async (as = s.financier, query = `month=${NOV}`) =>
    dataOf<Accruals>(
      await as.get(`${BASE}/accruals/summary?${query}`).expect(200),
    );
  const file = async (path: string, as = exporter) => {
    const response = await as
      .get(`${BASE}/${path}`)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          done(null, Buffer.concat(chunks));
        });
      })
      .expect(200);
    const files = unzipSync(new Uint8Array(response.body as Buffer));
    const read = (name: string) => strFromU8(files[name] ?? new Uint8Array());
    return {
      name: String(response.headers['content-disposition']),
      workbook: read('xl/workbook.xml'),
      sheet: (n: number) => read(`xl/worksheets/sheet${String(n)}.xml`),
      all: Object.keys(files).map(read).join('\n'),
    };
  };

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    await calculationSetup(t);
    s = await adwaveNovember(t);
    periodId = s.project.latestPeriod.id;
    // Второй период без чека и команды: данные неполные, а не нулевые
    const { dealId } = await t.prisma.projectPeriod.findUniqueOrThrow({
      where: { id: periodId },
    });
    secondId = (
      await t.prisma.projectPeriod.create({
        data: {
          projectId: s.project.id,
          dealId,
          seqNo: 2,
          startsOn: new Date('2027-01-01'),
          endsOn: new Date('2027-01-31'),
          prolongationDueOn: new Date('2027-01-01'),
        },
      })
    ).id;
    await drain();
    november = dataOf<{ id: string }>(
      await s.financier
        .post('/adwave-payroll/statements', { month: NOV })
        .expect(201),
    ).id;
    await s.recalc(DEC, 'dec-report');
    const role = await createRole(s.ceo, {
      grants: [
        { resource: 'analytics', level: 'READ', scope: 'ALL' },
        { resource: 'projects', level: 'READ', scope: 'ALL' },
        { resource: 'project_finance', level: 'READ', scope: 'ALL' },
        { resource: 'accruals', level: 'BASIS', scope: 'ALL' },
        { resource: 'accrual_export', level: 'ALLOWED', scope: 'ALL' },
      ],
    });
    exporter = (await loginWithRole(t, role.id)).api;
  });
  afterAll(async () => {
    await t.close();
  });

  it('период учтён один раз и сходится с экономикой 2.6; пропуск виден', async () => {
    const report = await projects();
    expect(report.periods).toBe(2);
    expect(report.incomplete).toBeGreaterThanOrEqual(1);
    const one = dataOf<{
      checkKzt: string;
      actual: { fotTotal: string | null; margin: string | null };
    }>(await s.ceo.get(`/finance/project-economics/${periodId}`).expect(200));
    const rows = dataOf<Page<Row>>(
      await s.ceo
        .get(`${BASE}/projects?${RANGE}&version=${report.version}`)
        .expect(200),
    );
    const row = rows.items.find((r) => r.projectPeriodId === periodId);
    expect(row?.reasons).toEqual([]);
    expect(row?.fact).toMatchObject({
      check: one.checkKzt,
      fot: one.actual.fotTotal,
      margin: one.actual.margin,
    });
    const metric = dataOf<{
      included: number;
      items: {
        projectPeriodId: string;
        included: boolean;
        value: string | null;
        reasons: { code: string }[];
      }[];
    }>(
      await s.ceo
        .get(
          `${BASE}/projects/metrics/margin?${RANGE}&version=${report.version}`,
        )
        .expect(200),
    );
    expect(metric.included).toBe(report.totals.margin?.included);
    const excluded = metric.items.find((i) => i.projectPeriodId === secondId);
    expect(excluded).toMatchObject({ included: false, value: null });
    expect(excluded?.reasons.map((r) => r.code)).toContain('CHECK_MISSING');
  });

  it('размер страницы итогов не меняет, фильтр меняет и строки, и итоги', async () => {
    const report = await projects();
    const page = dataOf<Page<Row>>(
      await s.ceo
        .get(`${BASE}/projects?${RANGE}&limit=1&version=${report.version}`)
        .expect(200),
    );
    expect(page).toMatchObject({ meta: { total: 2 } });
    expect(page.items).toHaveLength(1);
    expect((await projects()).totals).toEqual(report.totals);
    const complete = await projects(s.ceo, `${RANGE}&completeness=INCOMPLETE`);
    expect(complete.periods).toBe(report.incomplete);
    expect(complete.version).not.toBe(report.version);
    expect(
      (await projects(s.ceo, 'from=2025-01-01&to=2025-01-31')).periods,
    ).toBe(0);
    await s.ceo
      .get(`${BASE}/projects/summary?from=2026-12-02&to=2026-12-01`)
      .expect(422);
  });

  it('начисления сходятся с ведомостью; перенос виден один раз', async () => {
    const report = await accruals();
    const statement = await s.statement(november);
    expect(report).toMatchObject({
      employees: 2,
      payable: statement.totals?.preliminary,
      future: statement.totals?.future,
      confirmed: '0',
      statement: { status: statement.status, revision: statement.revision },
    });
    const version = `month=${NOV}&version=${report.version}`;
    const detail = dataOf<{
      runId: string;
      futureLines: { targetMonth: string; amount: string }[];
      roles: { projects: unknown[] }[];
    }>(
      await s.financier
        .get(`${BASE}/accruals/${s.target.employee.id}?${version}`)
        .expect(200),
    );
    expect(detail.roles[0]?.projects).toHaveLength(1);
    expect(detail.futureLines).toMatchObject([{ targetMonth: DEC }]);
    const december = await accruals(s.financier, `month=${DEC}`);
    expect(december.incoming).toBe(report.future);
  });

  it('отбор по проекту скрывает общий оклад и сумму к выплате', async () => {
    const query = `month=${NOV}&projectId=${s.project.id}`;
    const report = await accruals(s.financier, query);
    expect(report.payable).toBeNull();
    expect(report.projectAmount).not.toBeNull();
    const rows = dataOf<Page<AccrualRow>>(
      await s.financier
        .get(`${BASE}/accruals?${query}&version=${report.version}`)
        .expect(200),
    );
    expect(
      rows.items.every((r) => r.salary === null && r.payable === null),
    ).toBe(true);
  });

  it('права: экономика, начисления и выгрузка проверяются отдельно', async () => {
    const report = await projects();
    // Финансист видит начисления, но не маржу
    await s.financier.get(`${BASE}/projects/summary?${RANGE}`).expect(403);
    expect((await accruals()).canExport).toBe(false);
    await s.financier
      .get(`${BASE}/accruals/export?month=${NOV}&version=${report.version}`)
      .expect(403);
    await s.ceo
      .get(`${BASE}/projects/export?${RANGE}&version=${report.version}`)
      .expect(403);
    await s.target.api.get(`${BASE}/accruals/summary?month=${NOV}`).expect(403);
    await s.lead.api.get(`${BASE}/projects/summary?${RANGE}`).expect(403);
    // Направление без оплаты AdWave в отчёт не попадает, чужой ID ничего не раскрывает
    const foreign = await s.ceo.get(
      `${BASE}/projects/summary?${RANGE}&directionId=${t.directions.QAITADAN}`,
    );
    expect(foreign.status).toBe(422);
    await s.ceo
      .get(
        `${BASE}/projects/${s.target.employee.id}?${RANGE}&version=${report.version}`,
      )
      .expect(404);
  });

  it('доступ «свои»: одна собственная строка, чужая — 404', async () => {
    const role = await createRole(s.ceo, {
      grants: [
        { resource: 'analytics', level: 'READ', scope: 'ALL' },
        { resource: 'accruals', level: 'BASIS', scope: 'SELF' },
      ],
    });
    await t.prisma.userRole.create({
      data: { userId: s.target.user.id, roleId: role.id },
    });
    const own = await accruals(s.target.api);
    expect(own.employees).toBe(1);
    await s.target.api
      .get(
        `${BASE}/accruals/${s.lead.employee.id}?month=${NOV}&version=${own.version}`,
      )
      .expect(404);
    // Отозванная роль закрывает отчёт сразу
    await t.prisma.userRole.deleteMany({
      where: { userId: s.target.user.id, roleId: role.id },
    });
    await s.target.api.get(`${BASE}/accruals/summary?month=${NOV}`).expect(403);
  });

  it('Excel: вся выборка, понятные листы и имя; закрытого в файле нет', async () => {
    const report = await projects(exporter);
    expect(report.state).toBe('CURRENT');
    const book = await file(
      `projects/export?${RANGE}&version=${report.version}`,
    );
    expect(book.name).toContain('AdWave_economics_2026-11-01_2027-01-31.xlsx');
    for (const sheet of ['Свод', 'Проекты', 'Расшифровка', 'Требует уточнения'])
      expect(book.workbook).toContain(sheet);
    for (const id of [periodId, secondId]) expect(book.sheet(2)).toContain(id);
    expect(book.sheet(1)).toContain(report.version);
    const own = await accruals(exporter);
    const payroll = await file(
      `accruals/export?month=${NOV}&version=${own.version}`,
    );
    expect(payroll.name).toContain('AdWave_accruals_2026-11.xlsx');
    expect(payroll.sheet(1)).toContain(`<v>${own.payable ?? ''}</v>`);

    // Без права на основания расшифровки и ФИО исполнителей в книге нет
    const role = await createRole(s.ceo, {
      grants: [
        { resource: 'analytics', level: 'READ', scope: 'ALL' },
        { resource: 'projects', level: 'READ', scope: 'ALL' },
        { resource: 'project_finance', level: 'READ', scope: 'ALL' },
        { resource: 'accruals', level: 'READ', scope: 'ALL' },
        { resource: 'accrual_export', level: 'ALLOWED', scope: 'ALL' },
      ],
    });
    const narrow = (await loginWithRole(t, role.id)).api;
    const { version } = await projects(narrow);
    const closed = await file(
      `projects/export?${RANGE}&version=${version}`,
      narrow,
    );
    expect(closed.workbook).not.toContain('Расшифровка');
    expect(closed.all).not.toContain(s.target.employee.id);
    await narrow.get(`${BASE}/accruals/summary?month=${NOV}`).expect(403);
  });

  it('правка качества: выгрузка ждёт пересчёта, старая версия — конфликт', async () => {
    const before = await projects(exporter);
    const query = `${RANGE}&version=${before.version}`;
    const row = await t.prisma.adwaveQualityEvaluation.findFirstOrThrow({
      where: { periodId, employeeId: s.target.employee.id },
    });
    await s.evaluate(s.target, row.version, EIGHT).expect(200);

    const updating = await projects(exporter);
    expect(updating.state).toBe('UPDATING');
    expect(updating.totals.fot).toEqual(before.totals.fot);
    expect(
      errorOf(
        await exporter
          .get(`${BASE}/projects/export?${RANGE}&version=${updating.version}`)
          .expect(409),
      ).code,
    ).toBe('FINANCE_REPORT_OUTDATED');

    await drain();
    for (const path of [
      `projects?${query}`,
      `projects/${periodId}?${query}`,
      `projects/export?${query}`,
    ])
      expect(
        errorOf(await exporter.get(`${BASE}/${path}`).expect(409)).code,
      ).toBe('FINANCE_REPORT_CHANGED');
    const after = await projects(exporter);
    expect(after.state).toBe('CURRENT');
    const detail = dataOf<{ changes: { sourceType: string }[] }>(
      await exporter
        .get(`${BASE}/projects/${periodId}?${RANGE}&version=${after.version}`)
        .expect(200),
    );
    expect(detail.changes.map((c) => c.sourceType)).toContain('QUALITY');
  });

  it('закрытие ноября: ФОТ прежний, меняется только категория; декабрь ссылается на источник', async () => {
    const before = await projects(exporter);
    const { revision } = await s.statement(november);
    await s.financier
      .post(`/adwave-payroll/statements/${november}/submit`, { revision })
      .expect(200);
    await s.approver
      .post(`/adwave-payroll/statements/${november}/approve`, {
        revision,
        idempotencyKey: 'report-approve',
      })
      .expect(200);
    await s.decider
      .post(`/adwave-payroll/statements/${november}/close`, {
        revision,
        idempotencyKey: 'report-close',
      })
      .expect(200);
    await drain();

    const after = await projects(exporter);
    expect(after.totals.fot).toEqual(before.totals.fot);
    expect(after.totals.margin).toEqual(before.totals.margin);
    expect(after.totals.fotConfirmed).not.toEqual(before.totals.fotConfirmed);

    const closed = await accruals();
    expect(closed).toMatchObject({
      preliminary: '0',
      statement: { status: 'CLOSED' },
    });
    // Подтверждённые части и оклад тимлида дают сумму к выплате
    expect(BigInt(closed.confirmed) + BigInt(closed.salary ?? '0')).toBe(
      BigInt(closed.payable ?? '0'),
    );
    const december = await accruals(s.financier, `month=${DEC}`);
    expect(december.incoming).toBe(closed.future);
    const detail = dataOf<{
      incomingLines: { state: string; statementId: string; amount: string }[];
    }>(
      await s.financier
        .get(
          `${BASE}/accruals/${s.target.employee.id}?month=${DEC}&version=${december.version}`,
        )
        .expect(200),
    );
    expect(detail.incomingLines).toMatchObject([
      { state: 'CONFIRMED', statementId: november },
    ]);
  });
});
