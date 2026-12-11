import { screen, within } from '@testing-library/react';
import { renderAccruals as setup } from '../../test/accruals';

describe('начисления: поиск, сравнение месяцев и выгрузка', () => {
  it('поиск уходит в реестр и в итог', async () => {
    const { user, listed } = setup([]);
    await screen.findByRole('region', { name: 'Начисления' });
    await user.type(
      screen.getByRole('searchbox', {
        name: 'Поиск по сотруднику или проекту',
      }),
      'Альфа',
    );
    await vi.waitFor(() => {
      expect(listed.at(-1)?.get('q')).toBe('Альфа');
    });
  });

  it('сравнение по видам: суммы обоих месяцев, разница со знаком и итог', async () => {
    const { user, listed } = setup([]);
    await screen.findByRole('region', { name: 'Начисления' });
    await user.click(
      screen.getByRole('button', { name: 'Сравнить с месяцем' }),
    );
    const options = await screen.findAllByRole('option', {
      name: /^Сравнить с:/,
    });
    const base = options[0];
    if (!base) throw new Error('Нет месяцев для сравнения');
    await user.click(base);
    const table = await screen.findByRole('region', {
      name: /^Сравнение с месяцем/,
    });
    const salary = within(table).getByRole('row', { name: /Оклад/ });
    expect(salary).toHaveTextContent(/−50\s000/);
    const total = within(table).getByRole('row', { name: /Итого/ });
    expect(total).toHaveTextContent(/150\s000.*130\s000.*−20\s000/);
    const request = listed.find((params) => params.has('baseMonth'));
    expect(request?.get('month')).toMatch(/^\d{4}-\d{2}-01$/);
    expect(request?.get('baseMonth')).not.toBe(request?.get('month'));
  });

  it('выгрузка — только с правом; файл скачивается по текущим фильтрам', async () => {
    const created = vi.fn(() => 'blob:csv');
    const revoked = vi.fn();
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: created,
        revokeObjectURL: revoked,
      }),
    );
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const { user, listed } = setup(['accrual.export']);
    await user.click(
      await screen.findByRole('button', { name: 'Выгрузить CSV' }),
    );
    await vi.waitFor(() => {
      expect(click).toHaveBeenCalled();
    });
    const request = listed.find(
      (params) => params.has('accrualMonth') && !params.has('page'),
    );
    expect(request?.get('accrualMonth')).toMatch(/^\d{4}-\d{2}-01$/);
    expect(created).toHaveBeenCalledWith(expect.any(Blob));
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('без права на выгрузку кнопки нет', async () => {
    setup([]);
    await screen.findByRole('region', { name: 'Начисления' });
    expect(
      screen.queryByRole('button', { name: 'Выгрузить CSV' }),
    ).not.toBeInTheDocument();
  });
});
