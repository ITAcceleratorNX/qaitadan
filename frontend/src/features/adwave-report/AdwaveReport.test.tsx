import { screen, waitFor, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, HttpResponse, ok, server } from '../../test/server';

const NONE = { check: null, fot: null, tax: null, admin: null, cost: null };
const total = (value: string | null, included = 3) => ({
  value,
  included,
  total: 3,
});
const pair = (
  plan: string | null,
  fact: string | null,
  deviation: string | null,
) => ({
  plan,
  fact,
  deviation,
  included: plan === null ? 0 : 1,
});
const HEAD = {
  version: 'v1',
  directionId: 'd-1',
  currency: 'KZT',
  state: 'CURRENT',
  updatedAt: '2026-12-20T08:00:00Z',
  canExport: true,
  available: 3,
};
/** Контрольный пример ТЗ 2.7 §7. */
const PROJECTS = {
  ...HEAD,
  from: '2026-12-01',
  to: '2026-12-31',
  periods: 3,
  incomplete: 1,
  totals: {
    check: total('2700000.00'),
    fot: total('1200000.00', 2),
    fotConfirmed: total('1000000.00', 2),
    fotPreliminary: total('200000.00', 2),
    tax: total('81000.00'),
    admin: total('700000.00'),
    cost: total('2111250.00', 2),
    margin: total('288750.00', 2),
    marginPct: total('0.1203125', 2),
  },
  comparison: {
    check: pair('1800000.00', '1800000.00', '0.00'),
    fot: pair('802500.00', '808500.00', '6000.00'),
    tax: pair(null, null, null),
    admin: pair(null, null, null),
    cost: pair(null, null, null),
    margin: pair('324750.00', '318750.00', '-6000.00'),
    marginPct: pair('0.1804166667', '0.1770833333', '-0.33'),
  },
  projects: [{ id: 'pr-a', name: 'Проект А' }],
  responsibles: [],
};
const row = (id: string, over: object) => ({
  projectPeriodId: `per-${id}`,
  projectId: `pr-${id}`,
  projectName: `Проект ${id}`,
  seqNo: 1,
  startsOn: '2026-12-01',
  endsOn: '2026-12-31',
  responsible: null,
  fact: {
    ...NONE,
    fotConfirmed: null,
    fotPreliminary: null,
    margin: null,
    marginPct: null,
  },
  plan: null,
  deviation: null,
  complete: true,
  fotKnown: '0.00',
  refund: null,
  reasons: [],
  ...over,
});
const NO_RATE = row('В', {
  complete: false,
  fact: {
    ...NONE,
    check: '300000.00',
    fotConfirmed: null,
    fotPreliminary: null,
    margin: null,
    marginPct: null,
  },
  reasons: [{ code: 'LINES_NEED_REVIEW', issue: 'RATE_MISSING' }],
});
const pageOf = (items: object[], over: object = {}) => ({
  items,
  meta: { total: items.length, page: 1, limit: 25, ...over },
});
const ACCRUALS = {
  ...HEAD,
  month: '2026-12-01',
  statement: null,
  runVersion: 2,
  employees: 1,
  incomplete: 0,
  confirmed: '20000',
  preliminary: '0',
  salary: '0',
  penalties: '-5000',
  adjustments: '0',
  openingBalance: '0',
  incoming: '20000',
  future: '0',
  payable: null,
  projectAmount: null,
  employeeOptions: [],
  projects: [{ id: 'pr-a', name: 'Проект А' }],
};
const BASE = `${API}/analytics/adwave-finance`;
const ALL: Permission[] = [
  'references.read',
  'analytics.read',
  'project.finance.read',
  'accrual.basis.read',
];
const open = (route = '/finance/adwave-report', permissions = ALL) =>
  renderWithProviders(<App />, { route, session: sessionWith(permissions) });

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(pageOf([]))),
    http.get(`${API}/references/work-units`, () => ok(pageOf([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${BASE}/projects/summary`, () => ok(PROJECTS)),
    http.get(`${BASE}/projects`, () => ok(pageOf([row('А', {}), NO_RATE]))),
    http.get(`${BASE}/accruals/summary`, () => ok(ACCRUALS)),
    http.get(`${BASE}/accruals`, () => ok(pageOf([]))),
  );
});

describe('отчёт AdWave', () => {
  it('итоги, охват и сравнение с планом; неизвестное — «—» и причина, а не 0', async () => {
    open();
    expect(await screen.findByText('12,03 %')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Маржа: состав, 2 из 3 периодов' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/−0,33 п. п./)).toHaveLength(2);
    expect(screen.getByText(/Частичные данные: 1 из 3/)).toBeInTheDocument();
    const table = screen.getByRole('region', {
      name: 'Экономика проектов AdWave',
    });
    expect(
      within(table).getByText(/В условиях нет значения ставки/),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole('link', { name: 'Проект В' }),
    ).toHaveAttribute('href', '/projects/list/pr-В?tab=finance&period=per-В');
  });

  it('фильтры берутся из адреса и сохраняются при переходе между вкладками', async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${BASE}/projects/summary`, ({ request }) => {
        seen.push(new URL(request.url).search);
        return ok(PROJECTS);
      }),
    );
    const { user } = open(
      '/finance/adwave-report?project=pr-a&negative=1&from=2026-11-01&to=2026-12-31',
    );
    await screen.findByText('12,03 %');
    expect(seen[0]).toContain('projectId=pr-a');
    expect(seen[0]).toContain('negativeMargin=true');
    expect(seen[0]).toContain('from=2026-11-01');
    await user.click(screen.getByRole('tab', { name: 'Начисления' }));
    expect(
      await screen.findByText(/Ведомости за месяц ещё нет/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Экономика проектов' }));
    expect(
      await screen.findByRole('checkbox', { name: 'Отрицательная маржа' }),
    ).toBeChecked();
  });

  it('версия сменилась между сводкой и строками: обе загружаются заново', async () => {
    let summaries = 0;
    server.use(
      http.get(`${BASE}/projects/summary`, () => {
        summaries += 1;
        return ok({ ...PROJECTS, version: `v${String(summaries)}` });
      }),
      http.get(`${BASE}/projects`, ({ request }) =>
        new URL(request.url).searchParams.get('version') === 'v1'
          ? fail(409, 'FINANCE_REPORT_CHANGED', 'Данные отчёта изменились')
          : ok(pageOf([NO_RATE])),
      ),
    );
    open();
    expect(await screen.findByRole('link', { name: 'Проект В' })).toBeVisible();
    expect(summaries).toBe(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('выгрузка устаревшей версии: конфликт и «Обновить отчёт»', async () => {
    let summaries = 0;
    server.use(
      http.get(`${BASE}/projects/summary`, () => {
        summaries += 1;
        return ok(PROJECTS);
      }),
      http.get(`${BASE}/projects/export`, () =>
        fail(409, 'FINANCE_REPORT_CHANGED', 'Данные отчёта изменились'),
      ),
    );
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: 'Выгрузить в Excel' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Обновить отчёт' }),
    );
    await waitFor(() => {
      expect(summaries).toBe(2);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('идёт пересчёт — прежние данные видны, выгрузка закрыта; без права кнопки нет', async () => {
    server.use(
      http.get(`${BASE}/projects/summary`, () =>
        ok({ ...PROJECTS, state: 'UPDATING' }),
      ),
    );
    const first = open();
    expect(await screen.findByText('Обновляется')).toBeInTheDocument();
    expect(screen.getByText('12,03 %')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Выгрузить в Excel' }),
    ).toBeDisabled();
    first.unmount();
    server.use(
      http.get(`${BASE}/projects/summary`, () =>
        ok({ ...PROJECTS, canExport: false }),
      ),
    );
    open();
    await screen.findByText('12,03 %');
    expect(
      screen.queryByRole('button', { name: 'Выгрузить в Excel' }),
    ).toBeNull();
  });

  it('финансист видит только начисления; отозванный доступ убирает данные', async () => {
    server.use(
      http.get(`${BASE}/accruals/summary`, () =>
        ok({ ...ACCRUALS, projectAmount: '55000' }),
      ),
    );
    const { user } = open('/finance/adwave-report', [
      'references.read',
      'analytics.read',
      'accrual.basis.read',
    ]);
    expect(await screen.findByText('Начисления по проекту')).toBeVisible();
    expect(
      screen.queryByRole('tab', { name: 'Экономика проектов' }),
    ).toBeNull();
    server.use(
      http.get(`${BASE}/accruals/summary`, () =>
        fail(403, 'FORBIDDEN', 'Недостаточно прав'),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Обновить' }));
    expect(await screen.findByText('Данные недоступны')).toBeInTheDocument();
    expect(screen.queryByText('Начисления по проекту')).toBeNull();
  });

  it('постраничный вывод передаёт номер страницы, сортировка возвращает на первую', async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${BASE}/projects`, ({ request }) => {
        const query = new URL(request.url).searchParams;
        seen.push(`${query.get('page') ?? ''}:${query.get('sort') ?? ''}`);
        return HttpResponse.json({
          success: true,
          data: pageOf([NO_RATE], {
            total: 60,
            page: query.get('page') === '2' ? 2 : 1,
          }),
        });
      }),
    );
    const { user } = open();
    await user.click(await screen.findByRole('button', { name: 'Вперёд' }));
    expect(await screen.findByText('26–50 из 60')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Чек' }));
    await waitFor(() => {
      expect(seen).toEqual(['1:startsOn', '2:startsOn', '1:check']);
    });
  });
});
