import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import type { CalendarYear } from './api';

const year = (y: number): CalendarYear => ({
  year: y,
  months: [
    {
      month: `${String(y)}-01-01`,
      workingDays: 21,
      confirmed: {
        month: `${String(y)}-01-01`,
        workingDays: 21,
        confirmedById: 'u-1',
        confirmedAt: `${String(y)}-02-01T09:00:00.000Z`,
      },
    },
    { month: `${String(y)}-03-01`, workingDays: 19, confirmed: null },
  ],
  exceptions: [
    { day: `${String(y)}-01-02`, isWorking: false, name: 'Новый год' },
    { day: `${String(y)}-03-23`, isWorking: false, name: 'Наурыз' },
  ],
});

function setup(permissions: Permission[]) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const record = async (request: Request) => {
    calls.push({
      method: request.method,
      path: new URL(request.url).pathname.replace('/api/v1', ''),
      body: await request.json().catch(() => null),
    });
  };
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${API}/finance/calendar/:year`, ({ params }) =>
      ok(year(parseInt(params.year as string, 10))),
    ),
    http.put(`${API}/finance/calendar/days/:date`, async ({ request }) => {
      await record(request);
      return ok({ day: '2026-05-01', isWorking: false, name: 'Праздник' });
    }),
    http.post(
      `${API}/finance/calendar/months/:month/confirm`,
      async ({ request, params }) => {
        await record(request);
        return ok({
          month: params.month as string,
          workingDays: 19,
          confirmedById: 'u-1',
          confirmedAt: '2026-04-01T09:00:00.000Z',
        });
      },
    ),
    http.post(
      `${API}/finance/calendar/months/:month/unconfirm`,
      async ({ request, params }) => {
        await record(request);
        return ok({ month: params.month as string, confirmed: false });
      },
    ),
  );
  const view = renderWithProviders(<App />, {
    route: '/finance/calendar',
    session: sessionWith([
      'references.read',
      'finance.calendar.read',
      ...permissions,
    ]),
  });
  return { ...view, calls };
}

describe('производственный календарь', () => {
  it('без права правки — только просмотр месяцев и исключений', async () => {
    setup([]);
    const months = await screen.findByRole('region', { name: 'Месяцы' });
    expect(within(months).getByText('19')).toBeVisible();
    expect(within(months).getByText(/^Подтверждён/)).toBeVisible();
    expect(within(months).getByText('Не подтверждён')).toBeVisible();
    const exceptions = screen.getByRole('region', { name: 'Исключения' });
    expect(within(exceptions).getByText('Наурыз')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Добавить исключение' }),
    ).not.toBeInTheDocument();
    expect(within(months).queryAllByRole('button')).toHaveLength(0);
    expect(within(exceptions).queryAllByRole('button')).toHaveLength(0);
  });

  it('подтверждение месяца спрашивает, правка — только в неподтверждённом', async () => {
    const { user, calls } = setup(['finance.calendar.write']);
    const months = await screen.findByRole('region', { name: 'Месяцы' });
    await user.click(
      within(months).getByRole('button', { name: 'Подтвердить' }),
    );
    const question = await screen.findByRole('dialog', {
      name: /^Подтвердить/,
    });
    expect(within(question).getByText(/19 рабочих дней/)).toBeVisible();
    await user.click(
      within(question).getByRole('button', { name: 'Подтвердить' }),
    );
    await vi.waitFor(() => {
      expect(calls).toEqual([
        {
          method: 'POST',
          path: expect.stringMatching(
            /\/months\/\d{4}-03-01\/confirm$/,
          ) as string,
          body: null,
        },
      ]);
    });
    // Январь подтверждён: его исключение не правится, мартовское — да
    const exceptions = screen.getByRole('region', { name: 'Исключения' });
    expect(
      within(exceptions).getAllByRole('button', { name: 'Изменить' }),
    ).toHaveLength(1);
  });

  it('снять подтверждение можно только с причиной', async () => {
    const { user, calls } = setup(['finance.calendar.write']);
    const months = await screen.findByRole('region', { name: 'Месяцы' });
    await user.click(
      within(months).getByRole('button', { name: 'Снять подтверждение' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: /Снять подтверждение/,
    });
    await user.click(
      within(dialog).getByRole('button', { name: 'Снять подтверждение' }),
    );
    expect(await within(dialog).findByText('Заполните поле')).toBeVisible();
    expect(calls).toHaveLength(0);
    await user.type(
      within(dialog).getByLabelText(/Причина/),
      'Перенос выходного',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Снять подтверждение' }),
    );
    await vi.waitFor(() => {
      expect(calls[0]?.body).toEqual({ reason: 'Перенос выходного' });
    });
  });

  it('новое исключение уходит датой, признаком и названием', async () => {
    const { user, calls } = setup(['finance.calendar.write']);
    await user.click(
      await screen.findByRole('button', { name: 'Добавить исключение' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Исключение календаря',
    });
    const current = new Date().getFullYear();
    await user.type(
      within(dialog).getByLabelText(/^Дата/),
      `${String(current)}-05-01`,
    );
    await user.type(
      within(dialog).getByLabelText('Название'),
      'Праздник единства',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await vi.waitFor(() => {
      expect(calls).toEqual([
        {
          method: 'PUT',
          path: `/finance/calendar/days/${String(current)}-05-01`,
          body: { isWorking: false, name: 'Праздник единства' },
        },
      ]);
    });
  });
});
