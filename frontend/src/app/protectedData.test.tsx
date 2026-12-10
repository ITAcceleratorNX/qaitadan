import { fireEvent, screen, within } from '@testing-library/react';
import { isSensitive } from '../shared/api/sensitive';
import type { SessionResponse } from '../shared/api/schema';
import { profileFixture } from '../test/financeProfile';
import { page, renderWithProviders, sessionWith } from '../test/render';
import { API, fail, http, ok, server } from '../test/server';
import { App } from './App';

const PROFILE = profileFixture();
const READER = sessionWith(['finance.parameters.read', 'client.minimal.read']);
const WITHOUT_FINANCE = sessionWith(['client.minimal.read']);

/** Финансовый профиль отвечает по дате; 2020-05-01 — дата, на которой что-то меняется. */
function serveFinance(onChangedDate: (request: Request) => Response) {
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${API}/clients`, () => ok(page([]))),
    http.get(`${API}/finance/parameter-sets/on-date`, ({ request }) =>
      new URL(request.url).searchParams.get('date') === '2020-05-01'
        ? onChangedDate(request)
        : ok(PROFILE),
    ),
    http.get(`${API}/finance/parameter-sets`, () => ok(page([PROFILE]))),
  );
}

async function changeDate() {
  const current = await screen.findByRole('region', {
    name: 'Профиль на дату',
  });
  await within(current).findByText('Профиль 2026');
  fireEvent.change(within(current).getByLabelText('На дату'), {
    target: { value: '2020-05-01' },
  });
}

const menu = () => within(screen.getByRole('navigation', { name: 'Разделы' }));
const sensitiveQueries = (view: ReturnType<typeof renderWithProviders>) =>
  view.queryClient.getQueryCache().findAll({ predicate: isSensitive });

describe('защищённые данные', () => {
  it('403 без смены прав — «Данные недоступны», без подробностей и прежних сумм', async () => {
    serveFinance(() => fail(403, 'FORBIDDEN', 'Недостаточно прав'));
    server.use(http.get(`${API}/auth/me`, () => ok(READER.user)));
    renderWithProviders(<App />, {
      route: '/finance/settings',
      session: READER,
    });
    await changeDate();
    const current = screen.getByRole('region', { name: 'Профиль на дату' });
    expect(await within(current).findByText('Данные недоступны')).toBeVisible();
    expect(within(current).queryByText(/12\s800\s000/)).not.toBeInTheDocument();
    expect(within(current).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('право отозвали: раздел закрывается, суммы удаляются из кэша', async () => {
    serveFinance(() => fail(403, 'FORBIDDEN', 'Недостаточно прав'));
    server.use(http.get(`${API}/auth/me`, () => ok(WITHOUT_FINANCE.user)));
    const view = renderWithProviders(<App />, {
      route: '/finance/settings',
      session: READER,
    });
    await changeDate();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ошибка 403' }),
    ).toBeVisible();
    expect(
      menu().queryByRole('link', { name: 'Финансы' }),
    ).not.toBeInTheDocument();
    await vi.waitFor(() => {
      expect(sensitiveQueries(view)).toHaveLength(0);
    });
  });

  it('в другой вкладке вошёл другой пользователь: кэш прежнего очищается', async () => {
    const other: SessionResponse = {
      accessToken: 'token-of-other-user',
      expiresInSeconds: 900,
      user: {
        ...WITHOUT_FINANCE.user,
        id: '00000000-0000-4000-8000-000000000002',
      },
    };
    // Токен прежнего пользователя истёк, cookie уже принадлежит другому
    serveFinance((request) =>
      request.headers.get('Authorization') === `Bearer ${other.accessToken}`
        ? fail(403, 'FORBIDDEN', 'Недостаточно прав')
        : fail(401, 'UNAUTHORIZED', 'Токен истёк'),
    );
    const view = renderWithProviders(<App />, {
      route: '/finance/settings',
      session: READER,
    });
    await screen.findByRole('region', { name: 'Профиль на дату' });
    server.use(
      http.post(`${API}/auth/refresh`, () => ok(other)),
      http.get(`${API}/auth/me`, () => ok(other.user)),
    );
    await changeDate();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ошибка 403' }),
    ).toBeVisible();
    expect(
      view.queryClient
        .getQueryCache()
        .findAll({ queryKey: ['finance'] })
        .filter((query) => query.state.data !== undefined),
    ).toHaveLength(0);
  });
});
