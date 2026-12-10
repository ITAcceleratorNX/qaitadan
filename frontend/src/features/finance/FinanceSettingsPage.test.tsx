import { fireEvent, screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { profileFixture } from '../../test/financeProfile';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';

const ACTIVE = profileFixture();
const ARCHIVED = profileFixture({
  id: 'profile-0',
  name: 'Профиль 2025',
  status: 'ARCHIVED',
  effectiveFrom: '2025-01-01',
  effectiveTo: '2025-12-31',
  plannedProjectsCount: 4,
  plannedRevenue: '10240000.00',
});
const DRAFT = profileFixture({
  id: 'profile-2',
  name: 'Профиль 2027',
  status: 'DRAFT',
  effectiveFrom: '2027-01-01',
  approvedAt: null,
  approvedById: null,
});

function setup(permissions: Permission[]) {
  const dates: (string | null)[] = [];
  const created: unknown[] = [];
  const activated: unknown[] = [];
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${API}/finance/parameter-sets/on-date`, ({ request }) => {
      const date = new URL(request.url).searchParams.get('date');
      dates.push(date);
      return date === '2020-05-01'
        ? fail(404, 'NOT_FOUND', 'Не найдено')
        : ok(ACTIVE);
    }),
    http.get(`${API}/finance/parameter-sets`, ({ request }) => {
      const status = new URL(request.url).searchParams.get('status');
      return ok(
        page(
          status === 'ACTIVE'
            ? [ACTIVE]
            : status === 'ARCHIVED'
              ? [ARCHIVED]
              : [DRAFT],
        ),
      );
    }),
    http.post(`${API}/finance/parameter-sets`, async ({ request }) => {
      created.push(await request.json());
      return ok(DRAFT, 201);
    }),
    http.post(
      `${API}/finance/parameter-sets/${DRAFT.id}/activate`,
      async ({ request }) => {
        activated.push(await request.json());
        return fail(
          409,
          'CONFLICT',
          'Дата новой версии должна быть позже действующей',
        );
      },
    ),
  );
  const view = renderWithProviders(<App />, {
    route: '/finance/settings',
    session: sessionWith(['finance.parameters.read', ...permissions]),
  });
  return { ...view, dates, created, activated };
}

const section = (name: string) => screen.findByRole('region', { name });

describe('финансовые настройки', () => {
  it('показывают профиль на дату и плановую выручку из API', async () => {
    const { dates } = setup([]);
    const current = await section('Профиль на дату');
    expect(await within(current).findByText('Профиль 2026')).toBeVisible();
    expect(within(current).getByText(/12\s800\s000/)).toBeVisible();
    expect(within(current).getByText('3 %')).toBeVisible();
    expect(
      within(current).getByText('Бюджет 2026', { exact: false }),
    ).toBeVisible();
    expect(dates[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Без права правки нет черновиков и кнопок
    expect(
      screen.queryByRole('region', { name: 'Черновики' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Новая версия' }),
    ).not.toBeInTheDocument();
    const history = await screen.findByRole('list', { name: 'Версии профиля' });
    expect(within(history).getByText('Профиль 2025')).toBeVisible();
    expect(within(history).getByText(/10\s240\s000/)).toBeVisible();
  });

  it('без профиля на дату — понятное пустое состояние', async () => {
    const { dates } = setup([]);
    const current = await section('Профиль на дату');
    await within(current).findByText('Профиль 2026');
    fireEvent.change(within(current).getByLabelText('На дату'), {
      target: { value: '2020-05-01' },
    });
    await vi.waitFor(() => {
      expect(dates).toContain('2020-05-01');
    });
    expect(
      await within(current).findByText('На эту дату профиля нет'),
    ).toBeVisible();
  });

  it('новая версия — черновик со значениями действующей, налог долей', async () => {
    const { user, created } = setup(['finance.parameters.write']);
    const drafts = await section('Черновики');
    expect(
      await within(drafts).findByRole('group', {
        name: 'Черновик: Профиль 2027',
      }),
    ).toBeVisible();
    expect(
      within(drafts).queryByRole('button', { name: 'Активировать' }),
    ).not.toBeInTheDocument();
    await user.click(
      within(drafts).getByRole('button', { name: 'Новая версия' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Новая версия профиля' });
    expect(within(dialog).getByLabelText(/Налоговая ставка/)).toHaveValue('3');
    const date = within(dialog).getByLabelText(/^Действует с/);
    await user.clear(date);
    await user.type(date, '2027-01-01');
    await user.type(within(dialog).getByLabelText(/Основание/), 'Бюджет 2027');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await vi.waitFor(() => {
      expect(created).toHaveLength(1);
    });
    expect(created[0]).toEqual({
      name: 'Профиль 2026',
      effectiveFrom: '2027-01-01',
      plannedProjectsCount: 5,
      avgAgencyCheck: '2560000.00',
      taxRate: '0.03',
      monthlyAdminExpenses: '4400000.00',
      reason: 'Бюджет 2027',
    });
  });

  it('активация требует основание и показывает конфликт дат', async () => {
    const { user, activated } = setup([
      'finance.parameters.write',
      'finance.parameters.activate',
    ]);
    const draft = await screen.findByRole('group', {
      name: 'Черновик: Профиль 2027',
    });
    await user.click(
      within(draft).getByRole('button', { name: 'Активировать' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Активировать профиль?',
    });
    await user.click(
      within(dialog).getByRole('button', { name: 'Активировать' }),
    );
    expect(await within(dialog).findByText('Заполните поле')).toBeVisible();
    expect(activated).toHaveLength(0);
    await user.type(within(dialog).getByLabelText(/Основание/), 'Утверждено');
    await user.click(
      within(dialog).getByRole('button', { name: 'Активировать' }),
    );
    expect(await within(dialog).findByText(/позже действующей/)).toBeVisible();
    expect(activated[0]).toEqual({ reason: 'Утверждено' });
  });
});
