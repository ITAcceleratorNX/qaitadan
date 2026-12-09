import { screen } from '@testing-library/react';
import { page, renderWithProviders, sessionWithGrants } from '../test/render';
import { OPERATIONS_DIRECTOR } from '../test/profiles';
import { API, fail, http, ok, server } from '../test/server';
import { App } from './App';

const title = () => screen.findByRole('heading', { level: 1 });

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
});

describe('карточка записи по прямой ссылке', () => {
  const id = '7d3b1f0e-2a4c-4f5b-9c1d-0e8f6a2b3c4d';

  it('открывает карточку сотрудника с возвратом к списку', async () => {
    server.use(
      http.get(`${API}/employees/${id}`, () =>
        ok({
          id,
          fullName: 'Айгерим Тестова',
          category: 'STAFF',
          isActive: true,
        }),
      ),
    );
    renderWithProviders(<App />, {
      route: `/team/employees/${id}`,
      session: sessionWithGrants(OPERATIONS_DIRECTOR),
    });

    expect(await title()).toHaveTextContent('Команда');
    expect(
      await screen.findByRole('heading', { name: 'Айгерим Тестова' }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'К списку сотрудников' }),
    ).toHaveAttribute('href', '/team/employees');
    // Вкладка списка остаётся выбранной в навигации раздела
    expect(screen.getByRole('link', { name: 'Сотрудники' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('недоступная запись не раскрывает, есть ли она', async () => {
    server.use(
      http.get(`${API}/employees/${id}`, () =>
        fail(404, 'NOT_FOUND', 'Не найдено'),
      ),
    );
    renderWithProviders(<App />, {
      route: `/team/employees/${id}`,
      session: sessionWithGrants(OPERATIONS_DIRECTOR),
    });

    expect(
      await screen.findByRole('heading', { name: 'Запись недоступна' }),
    ).toBeVisible();
  });
});
