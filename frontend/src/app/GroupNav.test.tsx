import { screen, within } from '@testing-library/react';
import type { Permission } from '../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../test/render';
import { API, http, ok, server } from '../test/server';
import { App } from './App';

const own = (id: string, name: string, adwavePay: boolean) => ({
  id,
  name,
  code: id,
  adwavePay,
  isActive: true,
});

function open(route: string, permissions: Permission[]) {
  server.use(
    http.get(`${API}/references/directions`, () =>
      ok(page([own('d-aw', 'AdWave', true), own('d-pr', 'Production', false)])),
    ),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
  return renderWithProviders(<App />, {
    route,
    session: sessionWith(['references.read', ...permissions]),
  });
}
const menu = () =>
  within(screen.getByRole('navigation', { name: 'Вкладки: Финансы' }));

describe('Финансы: вкладки по группам', () => {
  it('зарплата: одна вкладка, внутри — направление и шаг, месяц сохраняется', async () => {
    const { user } = open('/finance/production-payroll?month=2026-11-01', [
      'accrual.read',
      'accrual.basis.read',
    ]);
    const groups = within(
      await screen.findByRole('navigation', { name: 'Зарплата' }),
    );
    expect(menu().getByRole('link', { name: 'Зарплата' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(groups.getByRole('link', { name: 'AdWave' })).toHaveAttribute(
      'href',
      '/finance/adwave-payroll?month=2026-11-01',
    );
    const steps = within(
      screen.getByRole('navigation', { name: 'Зарплата: Production' }),
    );
    expect(steps.getByRole('link', { name: 'Расчёт' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await user.click(steps.getByRole('link', { name: 'Ведомости' }));
    expect(
      await screen.findByRole('link', { name: 'Ведомости', current: 'page' }),
    ).toHaveAttribute(
      'href',
      '/finance/production-statements?month=2026-11-01',
    );
  });

  it('доступно одно направление: выбора нет', async () => {
    open('/finance/adwave-payroll', [
      'accrual.basis.read',
      'finance.calendar.read',
    ]);
    expect(await screen.findByLabelText('Месяц')).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Зарплата' })).toBeNull();
    expect(menu().getByRole('link', { name: 'Настройки' })).toHaveAttribute(
      'href',
      '/finance/calendar',
    );
  });
});
