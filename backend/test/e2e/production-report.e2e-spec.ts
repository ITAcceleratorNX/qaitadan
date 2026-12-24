import { strFromU8, unzipSync } from 'fflate';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { ensureAccrualPeriod } from '../support/finance';
import { productionProjects } from '../support/production-economics';

/** Месяц только этого файла: база общая для всех e2e-тестов. */
const MONTH = '2028-03-01';
const RANGE = `from=${MONTH}&to=2028-03-31`;
const BASE = '/analytics/production-finance/projects';

type Values = Record<string, string | null>;
interface Total {
  value: string | null;
  included: number;
  total: number;
}
interface Summary {
  version: string;
  state: string;
  periods: number;
  incomplete: number;
  canExport: boolean;
  totals: Record<string, Total>;
  comparison: Record<string, { included: number; deviation: string | null }>;
  unlinked: { count: number; amount: string } | null;
}
interface Row {
  projectPeriodId: string;
  version: string;
  fact: Values;
  plan: Values | null;
  deviation: Values | null;
  reasons: { code: string; article?: string; issue?: string }[];
}
interface Card {
  actual: Record<string, unknown>;
  production: Row & {
    freshness: string;
    complete: boolean;
    bonuses: string | null;
    byMonth: { month: string; fot: string }[];
    lateAdjustments: { amount: string; marginEffect: string } | null;
    problems: { code: string; employeeId?: string }[];
  };
}
interface Costs {
  version: string;
  detailed: boolean;
  total: string | null;
  roles: { roleName: string; plan: string | null; deviation: string | null }[];
  components: { component: string; article: string; amount: string }[];
  items: {
    component: string;
    amount: string;
    month: string;
    registeredMonth: string;
    salary: { amount: string; plannedProjects: number } | null;
  }[];
  meta: { total: number };
}
interface Page<T> {
  items: T[];
  meta: { total: number };
}

/** ТЗ 3.4–3.5: карточка, сводка, расшифровка и Excel показывают один и тот же расчёт. */
describe('Production 3.4–3.5: экономика проектов', () => {
  let t: TestApp;
  let s: Awaited<ReturnType<typeof productionProjects>>;

  const summary = async (as: ApiClient = s.ceo, query = RANGE) =>
    dataOf<Summary>(await as.get(`${BASE}/summary?${query}`).expect(200));
  const rows = async (version: string, query = '', as: ApiClient = s.ceo) =>
    dataOf<Page<Row>>(
      await as.get(`${BASE}?${RANGE}&version=${version}${query}`).expect(200),
    );
  const card = async (periodId: string, as: ApiClient = s.ceo) =>
    dataOf<Card>(
      await as.get(`/finance/project-economics/${periodId}`).expect(200),
    );
  const costs = async (periodId: string, query = '', as: ApiClient = s.ceo) =>
    dataOf<Costs>(
      await as
        .get(`/finance/project-economics/${periodId}/costs?limit=50${query}`)
        .expect(200),
    );
  const file = async (as: ApiClient, version: string) => {
    const response = await as
      .get(`${BASE}/export?${RANGE}&version=${version}`)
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
      workbook: read('xl/workbook.xml'),
      all: Object.keys(files).map(read).join('\n'),
    };
  };

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2028-04-05T08:00:00Z')),
    });
    s = await productionProjects(t, MONTH);
  });
  afterAll(async () => {
    await t.close();
  });

  it('проект А: 371 625 против плана 381 625, причина — монтаж', async () => {
    const { production, actual } = await card(s.a.periodId);
    expect(production).toMatchObject({
      freshness: 'CURRENT',
      complete: true,
      problems: [],
      fact: {
        check: '900000.00',
        fot: '152000.00',
        contractors: '40000.00',
        team: '192000.00',
        tax: '27000.00',
        admin: '309375.00',
        cost: '528375.00',
        margin: '371625.00',
        marginPct: '0.4129166667',
      },
      plan: { fot: '142000.00', contractors: '40000.00', cost: '518375.00' },
      deviation: {
        fot: '10000.00',
        contractors: '0.00',
        margin: '-10000.00',
        marginPct: '-1.11',
      },
    });
    expect(actual).toMatchObject({
      salaryShare: '60000.00',
      fotTotal: '192000.00',
      margin: '371625.00',
    });
    const detail = await costs(s.a.periodId, `&version=${production.version}`);
    expect(detail.total).toBe('192000.00');
    expect(detail.roles[0]).toMatchObject({
      plan: '12000.00',
      deviation: '10000.00',
    });
    expect(detail.items.find((l) => l.component === 'SALARY')?.salary).toEqual({
      amount: '300000.00',
      plannedProjects: 5,
    });
    expect((await costs(s.a.periodId, '&article=CONTRACTORS')).total).toBe(
      '40000.00',
    );
  });

  it('сводка: три чека, маржа двух проектов 341 625 и 28,47 %, план — у одного', async () => {
    const report = await summary();
    expect(report).toMatchObject({ periods: 3, incomplete: 1 });
    expect(report.totals.check).toEqual({
      value: '1400000.00',
      included: 3,
      total: 3,
    });
    expect(report.totals.margin).toEqual({
      value: '341625.00',
      included: 2,
      total: 3,
    });
    expect(report.totals.marginPct?.value).toBe('0.2846875000');
    expect(report.comparison.margin).toMatchObject({
      included: 1,
      deviation: '-10000.00',
    });
    const page = await rows(report.version, '&sort=margin&order=asc');
    expect(page.items.map((r) => [r.projectPeriodId, r.fact.margin])).toEqual([
      [s.b.periodId, '-30000.00'],
      [s.a.periodId, '371625.00'],
      [s.c.periodId, null],
    ]);
    const last = page.items[2];
    expect(last?.reasons).toEqual([
      expect.objectContaining({
        code: 'LINES_NEED_REVIEW',
        issue: 'RATE_NOT_AGREED',
      }),
    ]);
    expect(last?.fact).toMatchObject({ check: '200000.00', tax: '6000.00' });
    // Та же версия расчёта, что в карточке
    expect(page.items[1]?.version).toBe(
      (await card(s.a.periodId)).production.version,
    );
  });

  it('одна строка на странице итогов не меняет; отбор меняет строки и итоги', async () => {
    const report = await summary();
    const one = await rows(report.version, '&limit=1');
    expect(one.items).toHaveLength(1);
    expect(one.meta.total).toBe(3);
    const negative = await summary(s.ceo, `${RANGE}&negativeMargin=true`);
    expect(negative.periods).toBe(1);
    expect(negative.totals.margin?.value).toBe('-30000.00');
    expect((await summary(s.ceo, `${RANGE}&belowPlan=true`)).periods).toBe(1);
    expect(
      (await summary(s.ceo, 'from=2020-01-01&to=2020-01-31')).periods,
    ).toBe(0);
    const metric = dataOf<{
      items: { projectPeriodId: string; included: boolean }[];
    }>(
      await s.ceo
        .get(`${BASE}/metrics/margin?${RANGE}&version=${report.version}`)
        .expect(200),
    );
    expect(
      metric.items.find((i) => i.projectPeriodId === s.c.periodId)?.included,
    ).toBe(false);
  });

  it('права: без оснований нет людей, ставок и строк — выгрузка закрыта', async () => {
    const report = await summary(s.marginOnly);
    expect(report.unlinked).toBeNull();
    const detail = await costs(s.a.periodId, '', s.marginOnly);
    expect(detail).toMatchObject({
      detailed: false,
      total: null,
      items: [],
      roles: [],
      components: [],
    });
    const hidden = await card(s.c.periodId, s.marginOnly);
    expect(hidden.production.problems).toEqual([
      {
        code: 'LINES_NEED_REVIEW',
        article: 'FOT',
        month: MONTH,
        issue: 'RATE_NOT_AGREED',
      },
    ]);
    expect(report.canExport).toBe(false);
    await s.marginOnly
      .get(`${BASE}/export?${RANGE}&version=${report.version}`)
      .expect(403);

    const full = await file(s.exporter, (await summary(s.exporter)).version);
    for (const name of ['Свод', 'Проекты', 'Расшифровка', 'Требует уточнения'])
      expect(full.workbook).toContain(name);
    expect(full.all).toContain(s.smm.employee.fullName);
    expect(full.all).toContain('371625');

    await s.performer.get(`${BASE}/summary?${RANGE}`).expect(403);
    await s.performer
      .get(`/finance/project-economics/${s.a.periodId}/costs`)
      .expect(403);
    // CEO видит отчёт, но право на выгрузку отдельное
    await s.ceo
      .get(`${BASE}/export?${RANGE}&version=${report.version}`)
      .expect(403);
  });

  it('подтверждение меняет статус, а не сумму; прежняя версия — конфликт', async () => {
    const before = await summary();
    await t.prisma.accrual.updateMany({
      where: { id: { in: s.cuts.map((c) => c.id) } },
      data: { ...s.approved, version: 2 },
    });
    const conflict = await s.ceo
      .get(`${BASE}?${RANGE}&version=${before.version}`)
      .expect(409);
    expect(errorOf(conflict).code).toBe('FINANCE_REPORT_CHANGED');
    const after = await summary();
    expect(after.totals.team).toEqual(before.totals.team);
    expect(after.totals.teamConfirmed?.value).not.toBe(
      before.totals.teamConfirmed?.value,
    );
  });

  it('поздняя поправка входит разницей: виден месяц работы и влияние на маржу', async () => {
    await ensureAccrualPeriod(t.prisma, '2028-04-01');
    const late = await s.accrue(s.studio.employee.id, s.a, '5000', {
      kind: 'ADJUSTMENT',
      accrualMonth: new Date('2028-04-01'),
      assignmentId: s.shooting,
      adjustsAccrualId: s.shoot.id,
    });
    const { production } = await card(s.a.periodId);
    expect(production.fact.margin).toBe('366625.00');
    expect(production.lateAdjustments).toMatchObject({
      amount: '5000.00',
      marginEffect: '-5000.00',
    });
    const line = (await costs(s.a.periodId)).items.find(
      (l) => l.registeredMonth === '2028-04-01',
    );
    expect(line).toMatchObject({ month: MONTH, amount: '5000.00' });
    await t.prisma.accrual.update({
      where: { id: late.id },
      data: { status: 'CANCELLED' },
    });
    expect((await card(s.a.periodId)).production.fact.margin).toBe('371625.00');
  });

  it('премия с привязкой к проекту показана отдельно и маржу не меняет', async () => {
    const bonus = await s.accrue(s.smm.employee.id, s.a, '50000', {
      kind: 'BONUS',
    });
    const { production } = await card(s.a.periodId);
    expect(production).toMatchObject({
      bonuses: '50000.00',
      complete: true,
      fact: { margin: '371625.00' },
    });
    await t.prisma.accrual.update({
      where: { id: bonus.id },
      data: { status: 'CANCELLED' },
    });
  });

  it('расчёт отстал от условий оплаты: «Данные устарели», выгрузка закрыта', async () => {
    // Сохранён черновик по прежнему окладу 290 000, а условия уже 300 000
    await t.prisma.accrual.updateMany({
      where: { employeeId: s.smm.employee.id, kind: 'SALARY' },
      data: { amount: '290000.00', amountKzt: '290000.00' },
    });
    const report = await summary(s.exporter);
    expect(report.state).toBe('OUTDATED');
    // Показана последняя успешная версия
    expect(report.totals.margin?.value).toBe('343625.00');
    const blocked = await s.exporter
      .get(`${BASE}/export?${RANGE}&version=${report.version}`)
      .expect(409);
    expect(errorOf(blocked).code).toBe('FINANCE_REPORT_OUTDATED');
    await s.financier
      .post(`/finance/accrual-periods/${MONTH}/calculate`)
      .expect(200);
    const fresh = await summary(s.exporter);
    expect(fresh.state).toBe('CURRENT');
    expect(fresh.totals.margin?.value).toBe('341625.00');
  });
});
