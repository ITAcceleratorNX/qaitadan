import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import { projectFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';

const project = projectFixture();

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
});

describe('реестр проектов', () => {
  it('фильтр «Ответственный»: варианты с сервера, выбор уходит в запрос', async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/project-responsibles`, () =>
        ok([
          { id: 'u-aliya', fullName: 'Маркетолог Алия' },
          { id: 'u-bolat', fullName: 'Маркетолог Болат' },
        ]),
      ),
      http.get(`${API}/projects`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return ok(page([project]));
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<App />, {
      route: '/projects/list',
      session: sessionWith(['references.read', 'project.read']),
    });
    await screen.findByRole('link', { name: project.name });
    expect(queries.at(-1)?.has('responsibleUserId')).toBe(false);

    await user.click(screen.getByRole('button', { name: /Ответственный/ }));
    await user.click(
      await screen.findByRole('option', { name: 'Маркетолог Болат' }),
    );
    await vi.waitFor(() => {
      expect(queries.at(-1)?.get('responsibleUserId')).toBe('u-bolat');
    });
    await user.click(screen.getByRole('button', { name: 'Сбросить' }));
    await vi.waitFor(() => {
      expect(queries.at(-1)?.has('responsibleUserId')).toBe(false);
    });
  });

  it('скрытый правами ответственный — «Нет доступа», неназначенный — «Не задано»', async () => {
    // undefined в JSON не попадает: так сервер скрывает поле
    const hidden = projectFixture({
      id: 'p-hidden',
      name: 'Чужой проект',
      responsibleName: undefined,
    });
    const empty = projectFixture({
      id: 'p-empty',
      name: 'Без ответственного',
      responsibleName: null,
    });
    server.use(
      http.get(`${API}/project-responsibles`, () => ok([])),
      http.get(`${API}/projects`, () => ok(page([hidden, empty]))),
    );
    renderWithProviders(<App />, {
      route: '/projects/list',
      session: sessionWith(['references.read', 'project.read']),
    });
    const row = async (name: string) =>
      (await screen.findByRole('link', { name })).closest('tr');
    expect(await row('Чужой проект')).toHaveTextContent('Нет доступа');
    expect(await row('Без ответственного')).toHaveTextContent('Не задано');
  });
});
