import { screen, within } from '@testing-library/react';
import { renderAccruals as setup } from '../../test/accruals';

describe('начисления', () => {
  it('реестр: люди и проекты, причина вместо нуля, итог и фильтр', async () => {
    const { user, listed } = setup([]);
    const table = await screen.findByRole('region', { name: 'Начисления' });
    expect(within(table).getByText('Сотрудник Первый')).toBeVisible();
    expect(within(table).getAllByText('Проект Альфа')).toHaveLength(2);
    expect(within(table).getByText(/150\s000/)).toBeVisible();
    // Строка без суммы показывает причину, а не 0
    expect(within(table).getByText('Ставка не согласована')).toBeVisible();
    expect(
      await screen.findByLabelText('Итог по выбранным начислениям'),
    ).toHaveTextContent(/Строк: 2\. Подтверждено: 150\s000/);
    expect(listed[0]?.get('accrualMonth')).toMatch(/^\d{4}-\d{2}-01$/);

    // Панель месяца: итоги и блокеры; без прав — без кнопок
    const panel = await screen.findByRole('region', {
      name: /Расчётный месяц/,
    });
    expect(
      within(panel).getByText(/Проектная ставка · Черновик: 2/),
    ).toBeVisible();
    expect(within(panel).getByText(/Ставка не согласована — 1/)).toBeVisible();
    expect(within(panel).queryAllByRole('button')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Статус' }));
    await user.click(
      await screen.findByRole('option', { name: 'Требует уточнения' }),
    );
    await vi.waitFor(() => {
      expect(listed.at(-1)?.get('status')).toBe('NEEDS_REVIEW');
    });
    expect(
      within(
        await screen.findByRole('region', { name: 'Начисления' }),
      ).queryByText('Сотрудник Первый'),
    ).not.toBeInTheDocument();
  });

  it('предпросмотр показывает изменения до записи, «Рассчитать» пишет', async () => {
    const { user, calls } = setup(['accrual.calculate']);
    const panel = await screen.findByRole('region', {
      name: /Расчётный месяц/,
    });
    await user.click(
      await within(panel).findByRole('button', {
        name: 'Предпросмотр расчёта',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: /Предпросмотр/ });
    const changes = within(dialog).getByRole('region', {
      name: 'Изменения расчёта',
    });
    expect(within(changes).getByText('Сотрудник Третий')).toBeVisible();
    expect(within(changes).getByText('Новая')).toBeVisible();
    // Строки без изменений не загромождают таблицу
    expect(
      within(changes).queryByText('Без изменений'),
    ).not.toBeInTheDocument();
    // Предпросмотр ничего не пишет: вызван только он
    expect(calls.map(({ path }) => path)).toEqual([
      expect.stringMatching(
        /^\/finance\/accrual-periods\/\d{4}-\d{2}-01\/preview$/,
      ),
    ]);
    // Подтверждать без права нельзя
    expect(
      within(panel).queryByRole('button', { name: 'Подтвердить месяц' }),
    ).not.toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: 'Рассчитать' }),
    );
    await vi.waitFor(() => {
      expect(calls.at(-1)?.path).toMatch(/\/calculate$/);
    });
    expect(await screen.findByText(/Расчёт выполнен: новых 1/)).toBeVisible();
    expect(
      screen.queryByRole('dialog', { name: /Предпросмотр/ }),
    ).not.toBeInTheDocument();
  });

  it('подтверждение месяца спрашивает, а конфликт показывает и перечитывает', async () => {
    const { user, calls, periodReads } = setup(['accrual.approve']);
    const panel = await screen.findByRole('region', {
      name: /Расчётный месяц/,
    });
    await user.click(
      await within(panel).findByRole('button', { name: 'Подтвердить месяц' }),
    );
    const question = await screen.findByRole('dialog', {
      name: /^Подтвердить/,
    });
    await user.click(
      within(question).getByRole('button', { name: 'Подтвердить' }),
    );
    expect(await within(panel).findByText(/Месяц изменился/)).toBeVisible();
    expect(calls).toEqual([
      {
        path: expect.stringMatching(/\/confirm$/) as string,
        body: { version: 2 },
      },
    ]);
    await vi.waitFor(() => {
      expect(periodReads()).toBeGreaterThan(1);
    });
  });
});
