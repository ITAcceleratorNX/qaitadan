import { screen, waitFor, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { COSTS, PRODUCTION } from '../../test/production';
import { projectFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';

const total = (value: string | null, included: number) => ({
  value,
  included,
  total: 3,
});
const NONE = { plan: null, fact: null, deviation: null, included: 0 };
const EMPTY = Object.fromEntries(
  Object.keys(PRODUCTION.fact).map((key) => [key, null]),
);
/** Три проекта ТЗ 3.5 §7: чек 1 400 000 по трём, маржа 341 625 по двум. */
const SUMMARY = {
  version: 'v1',
  directionId: 'd-1',
  directionName: 'Qaitadan Production',
  currency: 'KZT',
  state: 'CURRENT',
  updatedAt: '2026-12-31T08:00:00Z',
  canExport: true,
  available: 3,
  from: '2026-12-01',
  to: '2026-12-31',
  periods: 3,
  incomplete: 1,
  totals: {
    check: total('1400000.00', 3),
    fot: total('369875.00', 2),
    contractors: total('40000.00', 3),
    team: total('409875.00', 2),
    teamConfirmed: total('387875.00', 2),
    teamPreliminary: total('22000.00', 2),
    tax: total('42000.00', 3),
    admin: total('481250.00', 3),
    cost: total('858375.00', 2),
    margin: total('341625.00', 2),
    marginPct: total('0.2846875', 2),
  },
  comparison: {
    ...Object.fromEntries(Object.keys(PRODUCTION.fact).map((k) => [k, NONE])),
    margin: {
      plan: '381625.00',
      fact: '371625.00',
      deviation: '-10000.00',
      included: 1,
    },
    marginPct: {
      plan: '0.424',
      fact: '0.4129',
      deviation: '-1.11',
      included: 1,
    },
  },
  unlinked: null,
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
  fact: EMPTY,
  plan: null,
  deviation: null,
  complete: true,
  version: PRODUCTION.version,
  known: PRODUCTION.known,
  bonuses: null,
  reasons: [],
  ...over,
});
const REASON = {
  code: 'LINES_NEED_REVIEW',
  article: 'FOT',
  issue: 'RATE_NOT_AGREED',
};
const ROWS = [
  row('А', {
    fact: PRODUCTION.fact,
    plan: PRODUCTION.plan,
    deviation: PRODUCTION.deviation,
  }),
  row('В', {
    complete: false,
    fact: { ...EMPTY, check: '200000.00', contractors: '0.00' },
    reasons: [REASON],
  }),
];
const BASE = `${API}/analytics/production-finance/projects`;
const ALL: Permission[] = [
  'references.read',
  'analytics.read',
  'project.finance.read',
];
const references = () => [
  http.get(`${API}/references/directions`, () => ok(page([]))),
  http.get(`${API}/references/work-units`, () => ok(page([]))),
  http.get(`${API}/references/enums`, () =>
    ok({
      accrualBlocker: [
        { code: 'RATE_NOT_AGREED', labelRu: 'Ставка не согласована' },
      ],
    }),
  ),
];
function open(route = '', permissions = ALL, summary: object = SUMMARY) {
  const lists: URLSearchParams[] = [];
  server.use(
    ...references(),
    http.get(`${BASE}/summary`, () => ok(summary)),
    http.get(`${BASE}/metrics/:metric`, () =>
      ok({
        metric: 'margin',
        value: '341625.00',
        included: 2,
        total: 3,
        items: [
          { ...row('А', {}), included: true, value: '371625.00' },
          {
            ...row('В', {}),
            included: false,
            value: null,
            reasons: [REASON],
          },
        ],
      }),
    ),
    http.get(BASE, ({ request }) => {
      lists.push(new URL(request.url).searchParams);
      return ok(page(ROWS));
    }),
  );
  const view = renderWithProviders(<App />, {
    route: `/finance/production-report${route}`,
    session: sessionWith(permissions),
  });
  return { ...view, lists };
}

describe('Отчёт Production', () => {
  it('итоги с охватом; пропуск назван причиной, а подтверждённый 0 ₸ — нулём', async () => {
    const { user } = open();
    const table = await screen.findByRole('region', {
      name: 'Экономика проектов Production',
    });
    expect(screen.getByText(/1\s400\s000/)).toBeVisible();
    expect(screen.getByText('28,47 %')).toBeVisible();
    const last = within(table).getByRole('row', { name: /Проект В/ });
    expect(within(last).getAllByText('Не рассчитано')).toHaveLength(3);
    expect(last).toHaveTextContent('Ставка не согласована');
    expect(last).toHaveTextContent(/\b0\s₸/);
    await user.click(
      screen.getByRole('button', { name: 'Посмотреть, чего не хватает' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Маржа' });
    expect(await within(dialog).findByText('Не вошёл')).toBeVisible();
    expect(dialog).toHaveTextContent('Где исправить: Финансы → Начисления');
  });

  it('отбор, сортировка и страница берутся из адреса и уходят на сервер', async () => {
    const { lists, user } = open(
      '?from=2026-11-01&to=2026-12-31&negative=1&psort=margin.asc',
    );
    await screen.findByRole('region', {
      name: 'Экономика проектов Production',
    });
    expect(Object.fromEntries(lists.at(-1) ?? [])).toMatchObject({
      from: '2026-11-01',
      to: '2026-12-31',
      negativeMargin: 'true',
      sort: 'margin',
      order: 'asc',
      version: 'v1',
    });
    await user.click(screen.getByRole('checkbox', { name: 'Ниже плана' }));
    await waitFor(() => {
      expect(lists.at(-1)?.get('belowPlan')).toBe('true');
    });
    expect(lists.at(-1)?.get('sort')).toBe('margin');
  });

  it('устаревшие данные: суммы остаются, выгрузка закрыта', async () => {
    open('', ALL, { ...SUMMARY, state: 'OUTDATED' });
    expect(await screen.findByText('Данные устарели')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Выгрузить в Excel' }),
    ).toBeDisabled();
    expect(screen.getByText(/1\s400\s000/)).toBeVisible();
  });

  it('пустая выборка предлагает сбросить фильтры', async () => {
    const { user, lists } = open('?below=1');
    server.use(
      http.get(BASE, ({ request }) => {
        lists.push(new URL(request.url).searchParams);
        return ok(page([]));
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Обновить' }));
    const reset = await screen.findByRole('button', {
      name: 'Сбросить фильтры',
    });
    await user.click(reset);
    await waitFor(() => {
      expect(lists.at(-1)?.has('belowPlan')).toBe(false);
    });
  });

  it('отзыв права: данных на экране не остаётся', async () => {
    const { user } = open();
    await screen.findByText(/1\s400\s000/);
    server.use(
      http.get(`${BASE}/summary`, () => fail(403, 'FORBIDDEN', 'Нет доступа')),
    );
    await user.click(screen.getByRole('button', { name: 'Обновить' }));
    await waitFor(() => {
      expect(screen.queryByText(/1\s400\s000/)).not.toBeInTheDocument();
    });
  });
});

describe('Проект → Финансы (Production)', () => {
  const project = projectFixture();
  const openCard = (production: object, permissions: Permission[] = []) => {
    const economics = {
      projectPeriodId: 'pp-1',
      projectId: project.id,
      projectName: project.name,
      directionId: project.directionId,
      seqNo: 1,
      startsOn: '2026-12-01',
      endsOn: '2026-12-31',
      checkKzt: '900000.00',
      currency: 'KZT',
      plan: null,
      actual: { status: 'CALCULATED', reasons: [] },
      deviation: null,
      adwave: null,
      production,
    };
    server.use(
      ...references(),
      http.get(`${API}/projects/${project.id}`, () => ok(project)),
      http.get(`${API}/finance/project-economics`, () => ok(page([economics]))),
      http.get(`${API}/finance/project-economics/:id`, () => ok(economics)),
      http.get(`${API}/finance/project-economics/:id/costs`, () => ok(COSTS)),
    );
    return renderWithProviders(<App />, {
      route: `/projects/list/${project.id}?tab=finance`,
      session: sessionWith([
        'references.read',
        'project.read',
        'project.finance.read',
        ...permissions,
      ]),
    });
  };

  it('статьи, отклонение и его причина — монтаж; из строки — к работе и начислению', async () => {
    openCard(PRODUCTION);
    const table = await screen.findByRole('region', {
      name: 'План и расчётный факт',
    });
    const margin = within(table).getByRole('row', { name: /^Маржа / });
    expect(margin).toHaveTextContent(/381\s625.*371\s625.*−10\s000/);
    const roles = await screen.findByRole('region', {
      name: 'Отклонение по ролям',
    });
    expect(
      within(roles).getByRole('row', { name: /Монтажёр/ }),
    ).toHaveTextContent(/12\s000.*22\s000.*\+10\s000/);
    const kinds = screen.getByRole('region', { name: 'Расходы по видам' });
    expect(
      within(kinds).getByRole('row', { name: /Доля оклада/ }),
    ).toHaveTextContent(/0\s₸.*60\s000/);
    const cut = screen.getByRole('row', { name: /Сотрудник Второй/ });
    expect(
      within(cut).getByRole('link', { name: 'Принятая работа' }),
    ).toHaveAttribute('href', '/tasks/task-1');
    expect(
      within(cut).getByRole('link', { name: /Начисления за/ }),
    ).toHaveAttribute('href', '/finance/accruals?month=2026-12-01');
  });

  it('план без получателей — «Нет разбивки плана», а не ноль', async () => {
    openCard({
      ...PRODUCTION,
      plan: { ...PRODUCTION.plan, fot: null, contractors: null },
      deviation: { ...PRODUCTION.deviation, fot: null, contractors: null },
    });
    expect(await screen.findAllByText('Нет разбивки плана')).toHaveLength(2);
  });
});
