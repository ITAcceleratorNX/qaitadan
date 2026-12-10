import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { projectFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import {
  REEL_UNIT,
  TASK_ENUMS,
  editorOption,
  taskFixture,
} from '../../test/task';

const asEditor = (permissions: Permission[]) => {
  const session = sessionWith(permissions);
  session.user.employeeId = 'e-editor';
  return session;
};

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([REEL_UNIT]))),
    http.get(`${API}/references/enums`, () => ok(TASK_ENUMS)),
  );
});

describe('задачник', () => {
  it('доска: пять колонок статусов, «Мои» уходит в запрос, просрочка отмечена', async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/tasks`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return ok(
          page([
            taskFixture(),
            taskFixture({
              id: 't-2',
              title: 'Обложки',
              status: 'ON_REVIEW',
              dueAt: '2020-01-01T00:00:00.000Z',
            }),
          ]),
        );
      }),
    );
    renderWithProviders(<App />, {
      route: '/tasks',
      session: asEditor(['references.read', 'task.read', 'task.execute']),
    });
    const review = await screen.findByRole('heading', { name: /На проверке/ });
    const column = review.closest('section');
    if (!column) throw new Error('Колонки нет');
    expect(within(column).getByText('Обложки')).toBeInTheDocument();
    expect(within(column).getByText('Просрочена')).toBeInTheDocument();
    for (const title of ['Назначена', 'В работе', 'На доработке', 'Принята'])
      expect(
        screen.getByRole('heading', { name: new RegExp(title) }),
      ).toBeInTheDocument();
    expect(queries.at(-1)?.get('assignee')).toBe('me');
    expect(queries.at(-1)?.get('statuses')).not.toContain('CANCELLED');
    // Поставить задачу без права task.create нельзя
    expect(
      screen.queryByRole('button', { name: 'Поставить задачу' }),
    ).not.toBeInTheDocument();
  });

  it('«Поставленные мной» и список: фильтр постановщика, ссылка на карточку', async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/tasks`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return ok(page([taskFixture()]));
      }),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/tasks',
      session: asEditor(['references.read', 'task.read']),
    });
    await user.click(
      await screen.findByRole('button', { name: 'Поставленные мной' }),
    );
    await user.click(screen.getByRole('button', { name: 'Список' }));
    const link = await screen.findByRole('link', {
      name: 'Смонтировать 2 ролика',
    });
    expect(link).toHaveAttribute('href', '/tasks/t-1');
    expect(queries.at(-1)?.get('assigner')).toBe('me');
    expect(queries.at(-1)?.has('assignee')).toBe(false);
  });

  it('постановка: позиция со свободным объёмом, больше свободного — ошибка, иначе резерв в запросе', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/tasks`, () => ok(page([]))),
      http.get(`${API}/projects`, () =>
        ok(
          page([
            projectFixture({
              status: 'ACTIVE',
              latestPeriod: {
                id: 'period-1',
              } as never,
            }),
          ]),
        ),
      ),
      http.get(`${API}/tasks/options`, () => ok([editorOption])),
      http.post(`${API}/tasks`, async ({ request }) => {
        body = await request.json();
        return ok(taskFixture({ id: 't-new' }), 201);
      }),
      http.get(`${API}/tasks/t-new`, () => ok(taskFixture({ id: 't-new' }))),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/tasks',
      session: asEditor(['references.read', 'task.read', 'task.create']),
    });
    await user.click(
      await screen.findByRole('button', { name: 'Поставить задачу' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Новая задача' });
    const pick = async (label: RegExp, option: RegExp) => {
      await user.click(within(dialog).getByRole('button', { name: label }));
      await user.click(await screen.findByRole('option', { name: option }));
    };
    await pick(/Проект/, /Тест-Маркета/);
    await pick(/Исполнитель/, /Монтажёр Ерлан/);
    await pick(/Позиция объёма/, /Reels: свободно 6/);
    await user.type(within(dialog).getByLabelText(/Название/), 'Монтаж');
    await user.type(within(dialog).getByLabelText(/Объём задачи/), '7');
    await user.click(within(dialog).getByRole('button', { name: 'Поставить' }));
    expect(await within(dialog).findByText('Свободно только 6')).toBeVisible();
    expect(body).toBeUndefined();

    await user.clear(within(dialog).getByLabelText(/Объём задачи/));
    await user.type(within(dialog).getByLabelText(/Объём задачи/), '2');
    await user.click(within(dialog).getByRole('button', { name: 'Поставить' }));
    await vi.waitFor(() => {
      expect(body).toMatchObject({
        projectId: 'p-1',
        projectPeriodId: 'period-1',
        scopeItemId: 'item-reels',
        assignmentId: 'a-editor',
        assigneeEmployeeId: 'e-editor',
        plannedVolume: '2',
        title: 'Монтаж',
      });
    });
  });
});
