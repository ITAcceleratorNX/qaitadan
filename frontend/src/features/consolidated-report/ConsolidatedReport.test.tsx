import { screen, waitFor, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';

const ADWAVE = { id: 'd-aw', name: 'AdWave', kind: 'ADWAVE' };
const PRODUCTION = { id: 'd-pr', name: 'Production', kind: 'PRODUCTION' };
const METRICS = [
  'check',
  'fot',
  'contractors',
  'tax',
  'admin',
  'cost',
  'margin',
  'marginPct',
];
const all = <T,>(value: T) =>
  Object.fromEntries(METRICS.map((m) => [m, value]));
const NONE = { plan: null, fact: null, deviation: null, included: 0 };
const part = (
  check: string,
  marginCheck: string,
  cost: string,
  margin: string,
  marginPct: string,
  [included, total]: [number, number],
  comparison: object = {},
) => ({
  periods: total,
  incomplete: total - included,
  marginCheck,
  totals: {
    ...all({ value: null, included: 0, total: 0 }),
    check: { value: check, included: total, total },
    cost: { value: cost, included, total },
    margin: { value: margin, included, total },
    marginPct: { value: marginPct, included, total },
  },
  comparison: { ...all(NONE), ...comparison },
});
const source = (direction: object) => ({
  ...direction,
  status: 'OK',
  state: 'CURRENT',
  updatedAt: '2026-12-20T08:00:00Z',
  version: 'src',
  unlinked: null,
});
/** Контрольный пример ТЗ 4.1 §4: шесть периодов. */
const SUMMARY = {
  version: 'v1',
  currency: 'KZT',
  state: 'CURRENT',
  updatedAt: '2026-12-20T08:00:00Z',
  unavailable: false,
  canExport: true,
  available: 6,
  from: '2026-12-01',
  to: '2026-12-31',
  directions: [
    {
      ...source(ADWAVE),
      ...part(
        '2700000.00',
        '2400000.00',
        '2111250.00',
        '288750.00',
        '0.1203125',
        [2, 3],
      ),
    },
    {
      ...source(PRODUCTION),
      ...part(
        '1400000.00',
        '1200000.00',
        '858375.00',
        '341625.00',
        '0.2846875',
        [2, 3],
      ),
    },
  ],
  total: part(
    '4100000.00',
    '3600000.00',
    '2969625.00',
    '630375.00',
    '0.1751041667',
    [4, 6],
    {
      margin: {
        plan: '706375.00',
        fact: '690375.00',
        deviation: '-16000.00',
        included: 2,
      },
      marginPct: {
        plan: '0.2616203704',
        fact: '0.2556944444',
        deviation: '-0.59',
        included: 2,
      },
    },
  ),
  projects: [{ id: 'pr-a', name: 'Проект А' }],
  responsibles: [],
};
const row = (id: string, direction: object, over: object = {}) => ({
  projectPeriodId: `per-${id}`,
  projectId: `pr-${id}`,
  projectName: `Проект ${id}`,
  direction,
  seqNo: 1,
  startsOn: '2026-12-01',
  endsOn: '2026-12-31',
  responsible: null,
  fact: {
    ...all(null),
    check: '900000.00',
    cost: '528375.00',
    margin: '371625.00',
  },
  plan: null,
  deviation: null,
  complete: true,
  refund: null,
  bonuses: null,
  reasons: [],
  ...over,
});
const NO_RATE = {
  complete: false,
  fact: all(null),
  reasons: [{ code: 'LINES_NEED_REVIEW', issue: 'RATE_MISSING' }],
};
const ROWS = [
  row('А', PRODUCTION),
  row('В', ADWAVE, NO_RATE),
  row('Г', PRODUCTION, {
    complete: false,
    fact: all(null),
    reasons: [{ code: 'PERIOD_IN_TWO_DIRECTIONS' }],
  }),
];

const pay = (over: object) => ({
  salary: null,
  variable: null,
  adjustments: '0.00',
  incoming: '0.00',
  future: '0.00',
  payable: null,
  projectAmount: null,
  ...over,
});
const WORKER = {
  ...pay({ salary: '300000.00', variable: '180000.00', payable: '480000.00' }),
  key: 'EMPLOYEE:e-1',
  employeeId: 'e-1',
  employeeName: 'Айгерим Тестова',
  recipientType: 'EMPLOYEE',
  state: 'PRELIMINARY',
  directions: [
    {
      ...pay({ variable: '60000', payable: '60000' }),
      directionId: ADWAVE.id,
      state: 'PRELIMINARY',
      salaryPlace: 'ELSEWHERE',
      accrued: '60000',
    },
    {
      ...pay({
        salary: '300000.00',
        variable: '120000.00',
        payable: '420000.00',
      }),
      directionId: PRODUCTION.id,
      state: 'CONFIRMED',
      salaryPlace: 'HERE',
      accrued: '420000.00',
    },
  ],
  projects: [],
  conflicts: [],
  issues: [],
};
const PARTNER = {
  ...WORKER,
  ...pay({ variable: '40000.00', payable: '40000.00' }),
  key: 'PARTNER:e-2',
  employeeId: 'e-2',
  employeeName: 'Студия Тест',
  recipientType: 'PARTNER',
  directions: [],
};
const payTotals = (
  payable: string | null,
  included: number,
  total: number,
) => ({
  recipients: total,
  incomplete: total - included,
  ...Object.fromEntries(
    [
      'salary',
      'variable',
      'adjustments',
      'incoming',
      'future',
      'projectAmount',
    ].map((k) => [k, { value: '0.00', included: total, total }]),
  ),
  payable: { value: payable, included, total },
});
const ACCRUALS = {
  ...SUMMARY,
  month: '2026-12-01',
  byProject: false,
  directions: [
    {
      ...source(ADWAVE),
      statement: { id: 'st-aw', status: 'DRAFT', revision: 1 },
      runVersion: 1,
    },
    {
      ...source(PRODUCTION),
      statement: { id: 'st-pr', status: 'CLOSED', revision: 3 },
      runVersion: 2,
    },
  ],
  statementMissing: false,
  preliminary: true,
  conflicts: 0,
  employees: {
    total: payTotals('480000.00', 1, 1),
    directions: [
      { directionId: ADWAVE.id, ...payTotals('60000', 1, 1) },
      { directionId: PRODUCTION.id, ...payTotals('420000.00', 1, 1) },
    ],
  },
  partners: {
    total: payTotals('40000.00', 1, 1),
    directions: [
      { directionId: ADWAVE.id, ...payTotals(null, 0, 0) },
      { directionId: PRODUCTION.id, ...payTotals('40000.00', 1, 1) },
    ],
  },
  recipients: [{ id: 'e-1', name: 'Айгерим Тестова' }],
};
const line = (over: object) => ({
  key: 'l-1',
  directionId: PRODUCTION.id,
  employeeId: 'e-1',
  recipientType: 'EMPLOYEE',
  section: 'CURRENT',
  component: 'SALARY',
  kind: 'SALARY',
  projectId: null,
  projectName: null,
  projectPeriodId: null,
  assignmentId: null,
  roleName: null,
  workMonth: '2026-12-01',
  amount: '300000.00',
  issues: [],
  salaryDirectionId: null,
  paymentTermId: null,
  accrualId: null,
  carry: null,
  ...over,
});

const BASE = `${API}/analytics/consolidated-finance`;
const ALL: Permission[] = [
  'references.read',
  'analytics.read',
  'project.finance.read',
  'accrual.basis.read',
];
const own = (id: string, name: string, adwavePay: boolean) => ({
  id,
  name,
  code: id,
  adwavePay,
  isActive: true,
});

function open(
  route = '/finance/consolidated-report',
  { summary = SUMMARY, accruals = ACCRUALS, permissions = ALL } = {},
) {
  const lists: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/references/directions`, () =>
      ok(page([own('d-aw', 'AdWave', true), own('d-pr', 'Production', false)])),
    ),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () =>
      ok({ accrualKind: [{ code: 'SALARY', labelRu: 'Оклад' }] }),
    ),
    http.get(`${BASE}/projects/summary`, () => ok(summary)),
    http.get(`${BASE}/projects`, ({ request }) => {
      lists.push(new URL(request.url).searchParams);
      return ok(page(ROWS));
    }),
    http.get(`${BASE}/projects/metrics/:metric`, () =>
      ok({
        metric: 'margin',
        value: '630375.00',
        included: 1,
        total: 2,
        items: [
          { ...ROWS[0], included: true, value: '371625.00' },
          { ...ROWS[1], included: false, value: null },
        ],
      }),
    ),
    http.get(`${BASE}/projects/:id/metrics/:metric`, ({ params }) =>
      ok({
        ...ROWS[0],
        metric: params.metric,
        value: params.metric === 'fot' ? '152000.00' : '371625.00',
        parts:
          params.metric === 'margin'
            ? ['check', 'fot'].map((metric) => ({
                metric,
                value: '152000.00',
                plan: null,
                deviation: null,
              }))
            : [],
        detailed: true,
        lines: [
          {
            key: 'c-1',
            article: 'FOT',
            component: 'SALARY',
            employeeId: 'e-1',
            employeeName: 'Айгерим Тестова',
            month: '2026-12-01',
            amount: '60000',
            confirmed: false,
            exclusion: null,
            accrualId: 'a-1',
            runId: null,
          },
        ],
      }),
    ),
    http.get(`${BASE}/accruals/summary`, () => ok(accruals)),
    http.get(`${BASE}/accruals`, ({ request }) =>
      ok(
        page(
          new URL(request.url).searchParams.get('group') === 'PARTNER'
            ? [PARTNER]
            : [WORKER],
        ),
      ),
    ),
    http.get(`${BASE}/accruals/:id`, () =>
      ok({
        ...WORKER,
        detailed: true,
        lines: [
          line({}),
          line({
            key: 'l-2',
            directionId: ADWAVE.id,
            component: 'VARIABLE',
            kind: 'PART',
            projectName: 'Проект А',
            amount: '60000',
          }),
        ],
      }),
    ),
  );
  return {
    lists,
    ...renderWithProviders(<App />, {
      route,
      session: sessionWith(permissions),
    }),
  };
}
const table = (name: string) => screen.findByRole('region', { name });
/** Пробелы в суммах неразрывные: сравниваем без них. */
const digits = (element: HTMLElement | undefined) =>
  (element?.textContent ?? '').replace(/\s/g, '');

describe('Сводный отчёт: экономика проектов', () => {
  it('итог и два направления: чеки, база маржи, 17,51 % и охват 4 из 6', async () => {
    open();
    const [, total, adwave, production] = within(
      await table('Итоги по направлениям'),
    ).getAllByRole('row');
    expect(digits(total)).toContain('Обанаправления4100000');
    expect(digits(total)).toContain('630375');
    expect(digits(total)).toContain('чекивмарже3600000');
    expect(digits(total)).toContain('17,51%');
    expect(digits(total)).toContain('4из6');
    expect(digits(adwave)).toContain('288750');
    expect(digits(production)).toContain('28,47%');
    const plan = screen.getByRole('region', {
      name: 'План и факт',
      hidden: true,
    });
    expect(digits(plan)).toContain('−16000');
    expect(digits(plan)).toContain('−0,59п.п.');
  });

  it('состав маржи направления показывает только его периоды и причину', async () => {
    const { user } = open();
    await user.click(
      await screen.findByRole('button', {
        name: 'Маржа, AdWave: состав, 2 из 3',
      }),
    );
    const parts = await table('Состав показателя «Маржа»');
    expect(within(parts).getByText('Не вошёл')).toBeVisible();
    expect(within(parts).getByText('Проект В')).toHaveAttribute(
      'href',
      '/projects/list/pr-В?tab=finance&period=per-В',
    );
    expect(within(parts).queryByText('Проект А')).toBeNull();
  });

  it('от маржи периода — к статье расхода и начислению', async () => {
    const { user } = open();
    await user.click(
      await screen.findByRole('button', {
        name: /Из чего сложилось: Проект А/,
      }),
    );
    await user.click(
      within(await table('Статьи')).getByRole('button', { name: 'ФОТ' }),
    );
    expect(
      within(await table('Начисления периода')).getByText('Айгерим Тестова'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Назад к марже' }));
    expect(await table('Статьи')).toBeVisible();
  });

  it('период в двух направлениях: причина видна в строке', async () => {
    open();
    expect(
      await screen.findByText(/Один период заявлен в двух направлениях/),
    ).toBeVisible();
  });

  it('отбор живёт в адресе; переключатель ведёт в отчёт направления с теми же датами', async () => {
    const { lists } = open(
      '/finance/consolidated-report?from=2026-11-01&to=2026-12-31&negative=1&psort=margin.asc&direction=d-pr',
    );
    await table('Договорные периоды');
    expect(Object.fromEntries(lists.at(-1) ?? [])).toMatchObject({
      from: '2026-11-01',
      to: '2026-12-31',
      negativeMargin: 'true',
      sort: 'margin',
      order: 'asc',
      directionId: 'd-pr',
      version: 'v1',
    });
    const nav = within(
      screen.getByRole('navigation', { name: 'Направление отчёта' }),
    );
    expect(nav.getByRole('link', { name: 'AdWave' })).toHaveAttribute(
      'href',
      '/finance/adwave-report?tab=projects&from=2026-11-01&to=2026-12-31&negative=1',
    );
    expect(nav.getByRole('link', { name: 'Production' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('источник не ответил: второе направление видно, повтор возвращает итог', async () => {
    let broken = true;
    const { user } = open();
    server.use(
      http.get(`${BASE}/projects/summary`, () =>
        ok(
          broken
            ? {
                ...SUMMARY,
                version: 'v0',
                unavailable: true,
                canExport: false,
                total: null,
                directions: [
                  SUMMARY.directions[0],
                  {
                    ...SUMMARY.directions[1],
                    status: 'UNAVAILABLE',
                    periods: null,
                    incomplete: null,
                    totals: null,
                    comparison: null,
                    marginCheck: null,
                  },
                ],
              }
            : SUMMARY,
        ),
      ),
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Production: данные сейчас не загрузились');
    const totals = await table('Итоги по направлениям');
    expect(within(totals).queryByText('Оба направления')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Выгрузить в Excel' }),
    ).toBeNull();
    broken = false;
    await user.click(within(alert).getByRole('button', { name: 'Повторить' }));
    expect(
      await within(await table('Итоги по направлениям')).findByText(
        'Оба направления',
      ),
    ).toBeVisible();
  });
});

describe('Сводный отчёт: начисления', () => {
  const ROUTE = '/finance/consolidated-report?tab=accruals&month=2026-12-01';

  it('сотрудник — одна строка 480 000; партнёр — в отдельной таблице', async () => {
    open(ROUTE);
    const rows = within(await table('Сотрудники')).getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(digits(rows[1])).toContain('480000');
    expect(rows[1]).toHaveTextContent('оклад учтён отдельно');
    expect(digits(await table('Партнёры'))).toContain('40000');
    expect(digits(await table('Итоги по сотрудникам'))).not.toContain('520000');
    expect(screen.getByText(/Итог предварительный/)).toBeVisible();
    const links = screen.getAllByRole('link', { name: /ведомость за/ });
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/finance/adwave-payroll?month=2026-12-01&tab=statements',
      '/finance/production-statements?month=2026-12-01&direction=d-pr',
    ]);
  });

  it('состав строки: части каждого направления отдельно', async () => {
    const { user } = open(ROUTE);
    await user.click(
      await screen.findByRole('button', { name: 'Айгерим Тестова' }),
    );
    const production = await screen.findByRole('region', {
      name: 'Production',
    });
    expect(production).toHaveTextContent('Оклад');
    expect(screen.getByRole('region', { name: 'AdWave' })).toHaveTextContent(
      'Ставка за период · Проект А',
    );
  });

  it('до ведомости под именем — начисленное с окладом, а не одна переменная часть', async () => {
    open(ROUTE);
    server.use(
      http.get(`${BASE}/accruals`, () =>
        ok(
          page([
            {
              ...WORKER,
              payable: null,
              conflicts: ['STATEMENT_MISSING'],
              directions: [
                WORKER.directions[0],
                { ...WORKER.directions[1], payable: null },
              ],
            },
          ]),
        ),
      ),
    );
    const row = within(await table('Сотрудники')).getAllByRole('row')[1];
    expect(digits(row)).toContain('начислено420000');
    expect(digits(row)).toContain('квыплате60000');
    expect(row).toHaveTextContent('оклад учтён здесь');
  });

  it('конфликт оклада назван, а сумма к выплате не показана', async () => {
    open(ROUTE, {
      accruals: {
        ...ACCRUALS,
        conflicts: 1,
        employees: { ...ACCRUALS.employees, total: payTotals(null, 0, 1) },
      },
    });
    server.use(
      http.get(`${BASE}/accruals`, () =>
        ok(
          page([
            {
              ...WORKER,
              payable: null,
              state: 'NEEDS_REVIEW',
              conflicts: ['SALARY_TWICE'],
            },
          ]),
        ),
      ),
    );
    expect(
      await screen.findByText(/Оклад включён в ведомости двух направлений/),
    ).toBeVisible();
    expect(screen.getByText(/посчитано 0 из 1 сотрудников/)).toBeVisible();
  });
});

describe('Сводный отчёт: доступ', () => {
  it('без прав на суммы — отказ, отказ сервера убирает данные', async () => {
    open('/finance/consolidated-report', {
      permissions: ['references.read', 'analytics.read', 'accrual.read'],
    });
    server.use(
      http.get(`${BASE}/accruals/summary`, () =>
        fail(403, 'FORBIDDEN', 'Недостаточно прав'),
      ),
    );
    await waitFor(() => {
      expect(screen.queryByRole('table')).toBeNull();
    });
    expect(
      screen.queryByRole('tab', { name: 'Экономика проектов' }),
    ).toBeNull();
  });

  it('на главной без выбранного направления — итоги двух направлений', async () => {
    localStorage.clear();
    const closed = { state: 'NO_ACCESS', data: null };
    server.use(
      http.get(`${API}/analytics/overview`, () =>
        ok({
          from: '2026-12-01',
          to: '2026-12-25',
          asOf: '2026-12-25',
          sales: closed,
          projects: closed,
          team: closed,
          finance: closed,
          prolongation: closed,
        }),
      ),
    );
    open('/');
    const block = await screen.findByRole('region', { name: 'Финансы' });
    await within(block).findByText('Маржинальность');
    expect(digits(block)).toContain('630375');
    expect(digits(block)).toContain('AdWave:288750');
    expect(
      within(block).getByRole('link', { name: 'Подробнее' }),
    ).toHaveAttribute(
      'href',
      expect.stringContaining(
        '/finance/consolidated-report?tab=projects&from=',
      ),
    );
  });
});
