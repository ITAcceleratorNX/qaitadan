import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import type { Permission } from '../auth/AuthContext';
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

function open(month: { current: typeof RUN | null }, extra: Permission[] = []) {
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
      ...extra,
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
    expect(body).toMatchObject({ expectedVersion: 2 });
  });

  it('роль вне расчёта: сотрудник назван, поправка уходит с его проектом', async () => {
    let body: unknown;
    open({ current: RUN }, ['accrual.adjust']);
    server.use(
      http.get(`${API}/adwave-payroll/months/:month`, () =>
        ok({
          current: RUN,
          history: [RUN],
          uncovered: [
            {
              code: 'ROLE_NOT_CALCULATED',
              status: 'NEEDS_CLARIFICATION',
              action: 'ADD_ADJUSTMENT',
              periodId: 'period-1',
              assignmentId: 'a-1',
              employeeId: 'e-2',
              employeeName: 'Дизайнер Проекта',
              projectId: 'p-1',
              projectName: 'Клиника',
            },
          ],
        }),
      ),
      http.post(`${API}/adwave-payroll/adjustments`, async ({ request }) => {
        body = await request.json();
        return ok({ ids: ['adj'], transferId: null, affectedMonths: [] }, 201);
      }),
    );
    const section = await screen.findByRole('region', {
      name: 'Без начисления',
    });
    expect(
      within(section).getByText(/Дизайнер Проекта — Клиника/),
    ).toBeVisible();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: 'Поправка или штраф' }),
    );
    const dialog = screen.getByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: /^Сотрудник/ }),
    );
    await user.click(
      await screen.findByRole('option', { name: 'Дизайнер Проекта — Клиника' }),
    );
    await user.type(within(dialog).getByLabelText(/Сумма/), '180000');
    await user.type(within(dialog).getByLabelText(/Основание/), 'Дизайн');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await vi.waitFor(() => {
      expect(body).toMatchObject({ employeeId: 'e-2', projectId: 'p-1' });
    });
  });

  it('сбой обновления: прежний результат помечен, «Повторить» запускает снова', async () => {
    let state = 'FAILED';
    open({ current: RUN });
    server.use(
      http.get(`${API}/adwave-payroll/refresh`, () =>
        ok({
          directionId: 'd-adwave',
          month: '2026-11-01',
          state,
          runId: 'run-1',
          runVersion: 2,
          lastSuccessAt: '2026-12-20T08:00:00Z',
          affectedEmployees: 3,
          problemRows: 0,
          lastAttemptAt: '2026-12-20T09:00:00Z',
          attempts: 1,
          errorCode: 'INTERNAL_ERROR',
          canRetry: true,
          statementStatus: 'DRAFT',
          statementRevision: 4,
          changes: [
            {
              sourceType: 'QUALITY',
              projectId: 'p-1',
              projectName: 'DR.ZUB',
              actorName: 'Тимлид',
              createdAt: '2026-12-20T08:59:00Z',
            },
          ],
        }),
      ),
      http.post(`${API}/adwave-payroll/refresh/retry`, () => {
        state = 'CURRENT';
        return ok({ queued: 1 });
      }),
    );
    const strip = await screen.findByRole('region', {
      name: 'Состояние расчёта',
    });
    expect(within(strip).getByText('Не удалось обновить')).toBeVisible();
    expect(strip).toHaveTextContent('версия ведомости 4');
    expect(strip).toHaveTextContent('затронуто сотрудников: 3');
    expect(strip).toHaveTextContent('оценка качества · DR.ZUB · Тимлид');
    await userEvent
      .setup()
      .click(within(strip).getByRole('button', { name: 'Повторить' }));
    expect(await within(strip).findByText('Актуально')).toBeVisible();
  });
});
