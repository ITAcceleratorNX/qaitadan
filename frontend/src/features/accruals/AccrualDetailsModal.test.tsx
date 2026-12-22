import { screen, within } from '@testing-library/react';
import { renderAccruals as setup } from '../../test/accruals';

describe('детализация начисления', () => {
  it('продление в середине месяца: дни каждого отрезка договора', async () => {
    const { user } = setup(['accrual.basis.read'], {
      detail: {
        calculation: {
          assignmentId: 'as-1',
          quantity: null,
          unitRate: '70000.00',
          factor: null,
          workingDays: null,
          monthWorkingDays: null,
          breakdown: {
            slices: [
              {
                from: '2026-11-20',
                to: '2026-12-19',
                workingDays: 14,
                sliceWorkingDays: 21,
              },
              {
                from: '2026-12-20',
                to: '2027-01-19',
                workingDays: 9,
                sliceWorkingDays: 22,
              },
            ],
          },
          formulaVersion: 'accruals-v2',
          comment: null,
          basisConfirmedById: null,
          basisConfirmedAt: null,
          approvedById: null,
          approvedAt: null,
        },
        history: [],
      },
    });
    const row = await screen.findByRole('row', { name: /Сотрудник Первый/ });
    await user.click(within(row).getByRole('button', { name: 'Подробнее' }));
    const dialog = await screen.findByRole('dialog', { name: 'Начисление' });
    expect(
      await within(dialog).findByText(/20\.11\.2026.*14 из 21 раб\. дней/),
    ).toBeVisible();
    expect(
      within(dialog).getByText(/20\.12\.2026.*9 из 22 раб\. дней/),
    ).toBeVisible();
  });

  it('детализация: основание только с правом, корректировка с причиной', async () => {
    const { user, calls } = setup(['accrual.basis.read', 'accrual.adjust'], {
      detail: {
        calculation: {
          assignmentId: 'as-1',
          quantity: null,
          unitRate: null,
          factor: '0.5',
          workingDays: 10,
          monthWorkingDays: 20,
          breakdown: null,
          formulaVersion: 'v1',
          comment: null,
          basisConfirmedById: 'u-1',
          basisConfirmedAt: '2026-11-30T10:00:00.000Z',
          approvedById: 'u-1',
          approvedAt: '2026-12-01T10:00:00.000Z',
        },
        history: [],
      },
    });
    const row = await screen.findByRole('row', { name: /Сотрудник Первый/ });
    await user.click(within(row).getByRole('button', { name: 'Подробнее' }));
    const dialog = await screen.findByRole('dialog', { name: 'Начисление' });
    expect(await within(dialog).findByText('10 из 20 раб. дней')).toBeVisible();
    expect(
      within(dialog).queryByRole('button', { name: 'Подтвердить основание' }),
    ).not.toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: 'Корректировка' }),
    );
    const form = await screen.findByRole('dialog', {
      name: 'Корректировка начисления',
    });
    await user.type(within(form).getByLabelText(/Сумма со знаком/), '0');
    await user.click(
      within(form).getByRole('button', { name: 'Добавить корректировку' }),
    );
    expect(
      await within(form).findByText('Корректировка не может быть нулевой'),
    ).toBeVisible();
    expect(within(form).getByText('Заполните поле')).toBeVisible();

    await user.clear(within(form).getByLabelText(/Сумма со знаком/));
    await user.type(
      within(form).getByLabelText(/Сумма со знаком/),
      '-20 000,50',
    );
    await user.type(within(form).getByLabelText(/Причина/), 'Ошибка в объёме');
    await user.click(
      within(form).getByRole('button', { name: 'Добавить корректировку' }),
    );
    await vi.waitFor(() => {
      expect(calls).toEqual([
        {
          path: '/finance/accruals/acc-1/adjustments',
          body: { amount: '-20000.50', reason: 'Ошибка в объёме' },
        },
      ]);
    });
    expect(await screen.findByText('Корректировка добавлена')).toBeVisible();
  });

  it('без права на основания расчёта нет, а без права корректировки — кнопки', async () => {
    const { user } = setup([]);
    const row = await screen.findByRole('row', { name: /Сотрудник Первый/ });
    await user.click(within(row).getByRole('button', { name: 'Подробнее' }));
    const dialog = await screen.findByRole('dialog', { name: 'Начисление' });
    expect(await within(dialog).findByText('Сотрудник Первый')).toBeVisible();
    expect(
      within(dialog).queryByRole('region', { name: 'Расчёт' }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Корректировка' }),
    ).not.toBeInTheDocument();
  });
});
