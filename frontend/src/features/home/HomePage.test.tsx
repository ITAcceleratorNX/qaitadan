import { screen } from '@testing-library/react';
import { App } from '../../app/App';
import type { AnalyticsOverviewResponse } from '../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';

const overview: AnalyticsOverviewResponse = {
  from: '2026-12-01',
  to: '2026-12-11',
  asOf: '2026-12-11',
  sales: { state: 'NO_ACCESS', data: null },
  projects: {
    state: 'NO_DATA',
    data: { active: 0, byDirection: [], items: [] },
  },
  team: {
    state: 'OK',
    data: {
      activeAssignments: 2,
      employees: [],
      planFact: [
        {
          projectId: 'pr-1',
          projectName: 'Кофейня',
          periodId: 'p-1',
          periodStartsOn: '2026-12-01',
          periodEndsOn: '2026-12-31',
          item: 'Ролики',
          workUnitName: 'Ролик',
          planned: '10',
          personalPlan: null,
          accepted: '2',
          remaining: '8',
          percent: '20.0',
        },
      ],
    },
  },
  finance: { state: 'NO_ACCESS', data: null },
  prolongation: {
    state: 'OK',
    data: {
      upcoming: 2,
      overdue: 0,
      extended: 3,
      notExtended: 1,
      ratePct: '75.0',
      reasons: [{ key: 'r-1', name: 'Бюджет', count: 1 }],
    },
  },
};

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
});

describe('главная: управленческий обзор', () => {
  it('75 % продлений, 20 % выполнения; закрытые блоки скрыты, пустой — «Нет данных»', async () => {
    server.use(http.get(`${API}/analytics/overview`, () => ok(overview)));
    renderWithProviders(<App />, {
      route: '/',
      session: sessionWith(['references.read', 'analytics.read']),
    });
    expect(await screen.findByText('75.0 %')).toBeInTheDocument();
    expect(screen.getByText('20.0 %')).toBeInTheDocument();
    expect(screen.getByText('Нет данных')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Продажи' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Финансы' })).toBeNull();
  });

  it('без права на обзор запрос не уходит', async () => {
    let called = false;
    server.use(
      http.get(`${API}/analytics/overview`, () => {
        called = true;
        return ok(overview);
      }),
    );
    renderWithProviders(<App />, {
      route: '/',
      session: sessionWith(['references.read']),
    });
    expect(await screen.findByText('Добро пожаловать')).toBeInTheDocument();
    expect(called).toBe(false);
  });
});
