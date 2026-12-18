import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';

const RUN = {
  id: 'run-1',
  directionId: 'd-adwave',
  month: '2026-11-01',
  calculatedOn: '2026-12-01',
  status: 'DRAFT',
  stale: true,
  version: 2,
  rulesVersion: 'adwave-2.2.0',
  employeeCount: 1,
  issueCount: 0,
  createdAt: '2026-12-01T08:00:00Z',
  totals: {
    newParts: '66818',
    salaries: '0',
    penalties: '0',
    adjustments: '0',
    incoming: '0',
    monthTotal: '66818',
    preliminary: '66818',
    future: '3182',
    incompleteEmployees: 0,
    refunds: [],
  },
};

function open(month: { current: typeof RUN | null }) {
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/adwave-payroll/months/:month`, () =>
      ok({ ...month, history: month.current ? [month.current] : [] }),
    ),
    http.get(`${API}/adwave-payroll/runs/run-1/employees`, () =>
      ok(
        page([
          {
            employeeId: 'e-1',
            employeeName: 'DR.ZUB Таргетолог',
            newParts: '66818',
            incoming: '0',
            salary: '0',
            penalties: '0',
            adjustments: '0',
            monthTotal: '66818',
            preliminary: '66818',
            complete: true,
            issueCount: 0,
          },
        ]),
      ),
    ),
  );
  return renderWithProviders(<App />, {
    route: '/finance/adwave-payroll',
    session: sessionWith([
      'references.read',
      'accrual.read',
      'accrual.basis.read',
      'accrual.calculate',
    ]),
  });
}

describe('Зарплата AdWave', () => {
  it('без расчёта — пустое состояние и одна главная кнопка «Рассчитать»', async () => {
    open({ current: null });
    expect(await screen.findByText('Расчёта за месяц пока нет')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Рассчитать' })).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Проверить данные' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Поправка или штраф' }),
    ).not.toBeInTheDocument();
  });

  it('черновик: итоги, «Нужен пересчёт» и строка сотрудника', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/adwave-payroll/runs`, async ({ request }) => {
        body = await request.json();
        return ok(RUN, 201);
      }),
    );
    open({ current: RUN });
    const summary = await screen.findByRole('region', {
      name: 'Итоги расчёта',
    });
    expect(within(summary).getByText('Нужен пересчёт')).toBeVisible();
    expect(
      await screen.findByRole('button', { name: 'DR.ZUB Таргетолог' }),
    ).toBeVisible();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Пересчитать' }));
    expect(body).toMatchObject({
      month: expect.any(String),
      expectedVersion: 2,
    });
  });
});
