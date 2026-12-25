import { ProductionReport } from '../../src/modules/finance/application/production-report';
import { FixedClock } from '../../src/platform/time/clock';
import { adwaveNovember, DEC, NOV } from '../support/adwave-statements';
import { type TestApp, createTestApp } from '../support/app';
import { createUser, TEST_PASSWORD } from '../support/factories';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  postLogin,
  sessionOf,
} from '../support/http';
import { productionProjects } from '../support/production-economics';
import { createRole, loginWithRole } from '../support/role-settings';
import { downloadWorkbook } from '../support/workbook';

const BASE = '/analytics/consolidated-finance/projects';
const RANGE = `from=${NOV}&to=2026-11-30`;

interface Total {
  value: string | null;
  included: number;
  total: number;
}
interface Part {
  periods: number | null;
  totals: Record<string, Total> | null;
  comparison: Record<
    string,
    { plan: string | null; fact: string | null; included: number }
  > | null;
  marginCheck: string | null;
}
interface Summary extends Omit<Part, 'periods'> {
  version: string;
  state: string;
  unavailable: boolean;
  canExport: boolean;
  available: number;
  directions: (Part & {
    id: string;
    name: string;
    kind: string;
    status: string;
  })[];
  total: Part | null;
  projects: { id: string }[];
}
interface Row {
  projectPeriodId: string;
  direction: { id: string; kind: string };
  fact: Record<string, string | null>;
}
interface Page {
  items: Row[];
  meta: { total: number };
}
interface Basis {
  value: string | null;
  detailed: boolean;
  parts: { metric: string; value: string | null }[];
  lines: { key: string; article: string; amount: string }[];
}

/** ТЗ 4.1: сводная экономика складывает отчёты 2.7 и 3.5 и не меняет их. */
describe('Сводная экономика AdWave и Production (e2e)', () => {
  let t: TestApp;
  let aw: Awaited<ReturnType<typeof adwaveNovember>>;
  let pr: Awaited<ReturnType<typeof productionProjects>>;
  let exporter: ApiClient;
  let production: string;

  const summary = async (as: ApiClient = aw.ceo, query = RANGE) =>
    dataOf<Summary>(await as.get(`${BASE}/summary?${query}`).expect(200));
  const rows = async (version: string, query = '', as: ApiClient = aw.ceo) =>
    dataOf<Page>(
      await as.get(`${BASE}?${RANGE}&version=${version}${query}`).expect(200),
    );
  const own = async (report: string) =>
    dataOf<{ totals: Record<string, Total> }>(
      await aw.ceo
        .get(`/analytics/${report}/projects/summary?${RANGE}`)
        .expect(200),
    ).totals;
  const kind = (report: Summary, value: string) => {
    const found = report.directions.find((d) => d.kind === value);
    if (!found) throw new Error(`No ${value}`);
    return found;
  };
  const READ = [
    { resource: 'analytics', level: 'READ', scope: 'ALL' },
    { resource: 'projects', level: 'READ', scope: 'ALL' },
    { resource: 'project_finance', level: 'READ', scope: 'ALL' },
  ];
  const login = async (grants: object[]) =>
    (await loginWithRole(t, (await createRole(aw.ceo, { grants })).id)).api;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    pr = await productionProjects(t, NOV);
    aw = await adwaveNovember(t);
    // Период DR.ZUB заканчивается 1 декабря: полный ФОТ — после расчёта двух месяцев
    await aw.recalc(DEC, 'consolidated-dec');
    production = t.directions.QAITADAN;
    exporter = await login([
      ...READ,
      { resource: 'accruals', level: 'BASIS', scope: 'ALL' },
      { resource: 'accrual_export', level: 'ALLOWED', scope: 'ALL' },
    ]);
  });
  afterAll(async () => {
    await t.close();
  });

  it('итог складывается из отчётов 2.7 и 3.5, маржинальность взвешена', async () => {
    const report = await summary();
    const [adwave, prod] = [
      await own('adwave-finance'),
      await own('production-finance'),
    ];
    for (const metric of ['check', 'fot', 'cost', 'margin', 'marginPct']) {
      expect(kind(report, 'ADWAVE').totals?.[metric]).toEqual(adwave[metric]);
      expect(kind(report, 'PRODUCTION').totals?.[metric]).toEqual(prod[metric]);
    }
    for (const metric of ['check', 'cost', 'margin']) {
      const total = report.total?.totals?.[metric];
      expect(Number(total?.value)).toBeCloseTo(
        Number(adwave[metric]?.value) + Number(prod[metric]?.value),
        2,
      );
      expect(total?.included).toBe(
        (adwave[metric]?.included ?? 0) + (prod[metric]?.included ?? 0),
      );
    }
    expect(Number(report.total?.totals?.marginPct?.value)).toBeCloseTo(
      Number(report.total?.totals?.margin?.value) /
        Number(report.total?.marginCheck),
      8,
    );
    expect(kind(report, 'PRODUCTION')).toMatchObject({
      marginCheck: '1200000.00',
      totals: { margin: { value: '341625.00', included: 2, total: 3 } },
      comparison: { margin: { plan: '381625.00', fact: '371625.00' } },
    });
  });

  it('строки не зависят от размера страницы; устаревшая версия — конфликт', async () => {
    const { version, total } = await summary();
    const all = await rows(version, '&sort=startsOn&order=asc');
    expect(all.meta.total).toBe(total?.periods);
    const ids = [];
    for (let page = 1; page <= all.meta.total; page += 1)
      ids.push(
        ...(
          await rows(
            version,
            `&sort=startsOn&order=asc&limit=1&page=${String(page)}`,
          )
        ).items.map((r) => r.projectPeriodId),
      );
    expect(ids).toEqual(all.items.map((r) => r.projectPeriodId));
    const conflict = await aw.ceo
      .get(`${BASE}?${RANGE}&version=${'0'.repeat(32)}`)
      .expect(409);
    expect(errorOf(conflict).code).toBe('FINANCE_REPORT_CHANGED');
  });

  it('состав показателя: пропуск с причиной, статьи и основания суммы', async () => {
    const { version, total } = await summary();
    const query = `${RANGE}&version=${version}`;
    const metric = dataOf<{
      value: string;
      items: {
        projectPeriodId: string;
        included: boolean;
        reasons: { code: string }[];
      }[];
    }>(await aw.ceo.get(`${BASE}/metrics/margin?${query}`).expect(200));
    expect(metric.value).toBe(total?.totals?.margin?.value);
    expect(
      metric.items.find((i) => i.projectPeriodId === pr.c.periodId),
    ).toMatchObject({
      included: false,
      reasons: [{ code: 'LINES_NEED_REVIEW' }],
    });
    const basis = async (as: ApiClient, id: string, name: string) =>
      dataOf<Basis>(
        await as
          .get(
            `${BASE}/${id}/metrics/${name}?${RANGE}&version=${(await summary(as)).version}`,
          )
          .expect(200),
      );
    const margin = await basis(aw.ceo, pr.a.periodId, 'margin');
    expect(margin).toMatchObject({ value: '371625.00', detailed: true });
    expect(margin.parts.map((p) => [p.metric, p.value])).toEqual([
      ['check', '900000.00'],
      ['fot', '152000.00'],
      ['contractors', '40000.00'],
      ['tax', '27000.00'],
      ['admin', '309375.00'],
    ]);
    const contractors = await basis(aw.ceo, pr.a.periodId, 'contractors');
    expect(contractors.lines.map((l) => Number(l.amount)).sort()).toEqual([
      -5000, 45000,
    ]);
    const target = aw.project.latestPeriod.id;
    const fot = await basis(aw.ceo, target, 'fot');
    expect(fot.value).not.toBeNull();
    const sum = fot.lines.reduce((s, l) => s + Number(l.amount), 0);
    expect(Math.abs(sum - Number(fot.value))).toBeLessThan(1);
    // Без права на основания — статьи есть, людей и ставок нет
    expect(await basis(pr.marginOnly, target, 'fot')).toMatchObject({
      detailed: false,
      lines: [],
    });
    await aw.ceo.get(`${BASE}/${target}/metrics/unknown?${query}`).expect(400);
  });

  it('фильтр одного направления совпадает с его отчётом', async () => {
    const report = await summary(aw.ceo, `${RANGE}&directionId=${production}`);
    expect(report.total).toBeNull();
    expect(report.directions).toHaveLength(1);
    expect(report.directions[0]?.totals?.margin).toEqual(
      (await own('production-finance')).margin,
    );
    const negative = await summary(aw.ceo, `${RANGE}&negativeMargin=true`);
    expect(kind(negative, 'PRODUCTION').totals?.margin?.value).toBe(
      '-30000.00',
    );
  });

  it('доступно одно направление: о втором ответ не говорит ничего', async () => {
    const { id } = await createRole(aw.ceo, {
      grants: READ,
      directionMode: 'ON_ASSIGNMENT',
    });
    const user = await createUser(t.prisma, { roles: [] });
    await t.prisma.userRole.create({
      data: {
        userId: user.id,
        roleId: id,
        directions: { create: { directionId: production } },
      },
    });
    const response = await postLogin(t.server, user.email, TEST_PASSWORD);
    const reader = clientFor(t.server, sessionOf(response, user));
    const report = await summary(reader);
    expect(report).toMatchObject({ total: null, canExport: false });
    expect(report.directions.map((d) => d.id)).toEqual([production]);
    expect(report.available).toBe(3);
    expect(JSON.stringify(report)).not.toContain(aw.project.id);
    expect(JSON.stringify(report)).not.toContain(t.directions.ADWAVE);
    const page = await rows(report.version, '', reader);
    expect(page.items.every((r) => r.direction.id === production)).toBe(true);
    await reader
      .get(`${BASE}/summary?${RANGE}&directionId=${t.directions.ADWAVE}`)
      .expect(403);
    await reader
      .get(
        `${BASE}/${aw.project.latestPeriod.id}/metrics/margin?${RANGE}&version=${report.version}`,
      )
      .expect(404);
  });

  it('аналитика без экономики проектов суммы не открывает', async () => {
    const analyst = await login([READ[0] ?? {}, READ[1] ?? {}]);
    await analyst.get(`${BASE}/summary?${RANGE}`).expect(403);
    await pr.performer.get(`${BASE}/summary?${RANGE}`).expect(403);
  });

  it('Excel: та же версия и все строки; без права и по чужой версии — отказ', async () => {
    const { version, total } = await summary(exporter);
    const book = await downloadWorkbook(
      exporter,
      `${BASE}/export?${RANGE}&version=${version}`,
    );
    expect(book.names).toEqual([
      'Свод',
      'Проекты',
      'Расшифровка',
      'Требует уточнения',
    ]);
    const page = await rows(version, '', exporter);
    for (const row of page.items)
      expect(book.sheet('Проекты')).toContain(row.projectPeriodId);
    expect(book.sheet('Свод')).toContain(version);
    expect(book.sheet('Свод')).toContain(
      `<v>${total?.totals?.margin?.value ?? ''}</v>`,
    );
    const ceo = await summary();
    await aw.ceo
      .get(`${BASE}/export?${RANGE}&version=${ceo.version}`)
      .expect(403);
    await exporter
      .get(`${BASE}/export?${RANGE}&version=${ceo.version}`)
      .expect(409);
  });

  it('сбой источника: второе направление видно, общего итога и файла нет', async () => {
    const source = t.app.get(ProductionReport);
    const before = await summary(exporter);
    // Настоящая ошибка базы внутри транзакции: точка сохранения должна её пережить
    const broken = jest
      .spyOn(source, 'collect')
      .mockImplementation(
        () => t.prisma.$queryRaw`SELECT 1 / 0` as unknown as never,
      );
    try {
      const report = await summary(exporter);
      expect(report).toMatchObject({
        unavailable: true,
        total: null,
        canExport: false,
      });
      expect(kind(report, 'PRODUCTION')).toMatchObject({
        status: 'UNAVAILABLE',
        totals: null,
        periods: null,
      });
      expect(kind(report, 'ADWAVE').totals).toEqual(
        kind(before, 'ADWAVE').totals,
      );
      const refused = await exporter
        .get(`${BASE}/export?${RANGE}&version=${report.version}`)
        .expect(409);
      expect(errorOf(refused).code).toBe('FINANCE_REPORT_SOURCE_UNAVAILABLE');
    } finally {
      broken.mockRestore();
    }
    expect((await summary(exporter)).version).toBe(before.version);
  });
});
