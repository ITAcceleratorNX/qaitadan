import { screen } from '@testing-library/react';
import { App } from '../../app/App';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { REEL_UNIT, TASK_ENUMS, taskFixture } from '../../test/task';

function serve(linked: boolean) {
  const task = taskFixture();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([REEL_UNIT]))),
    http.get(`${API}/references/enums`, () => ok(TASK_ENUMS)),
    http.get(`${API}/tasks/t-1`, () =>
      ok({ ...task, context: { ...task.context, linked } }),
    ),
    http.get(`${API}/tasks/t-1/submissions`, () => ok([])),
    http.get(`${API}/tasks/t-1/timeline`, () => ok([])),
    http.get(`${API}/events`, () => ok(page([]))),
  );
  return task;
}

describe('проект задачи', () => {
  it('открывается ссылкой, когда сервер разрешает открыть проект', async () => {
    const task = serve(true);
    renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionWith(['references.read', 'task.read', 'project.read']),
    });
    expect(
      await screen.findByRole('link', { name: task.context.title }),
    ).toHaveAttribute('href', `/projects/list/${task.projectId}`);
  });

  it('участнику задачи без доступа к проекту — название без ссылки, а не «Запись не найдена»', async () => {
    const task = serve(false);
    renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionWith(['references.read', 'task.read', 'project.read']),
    });
    expect(await screen.findByText(task.context.title)).toBeVisible();
    expect(
      screen.queryByRole('link', { name: task.context.title }),
    ).not.toBeInTheDocument();
  });
});
