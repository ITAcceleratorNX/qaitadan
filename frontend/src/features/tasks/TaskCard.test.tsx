import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type {
  Permission,
  TaskSubmissionResponse,
  TaskTimelineEntryResponse,
} from '../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';
import { REEL_UNIT, TASK_ENUMS, taskFixture } from '../../test/task';

const sessionOf = (employeeId: string, permissions: Permission[]) => {
  const session = sessionWith(['references.read', 'task.read', ...permissions]);
  session.user.employeeId = employeeId;
  return session;
};

const version = (
  overrides: Partial<TaskSubmissionResponse> = {},
): TaskSubmissionResponse => ({
  id: 's-2',
  taskId: 't-1',
  seqNo: 2,
  employeeId: 'e-editor',
  submittedById: 'u-editor',
  submittedAt: '2026-12-05T10:00:00.000Z',
  result: 'Исправил звук',
  links: ['https://drive.example/reels'],
  quantity: '2',
  items: [
    { position: 1, title: null, link: null, durationSeconds: 45 },
    { position: 2, title: null, link: null, durationSeconds: 65 },
  ],
  files: [],
  ...overrides,
});

const timeline: TaskTimelineEntryResponse[] = [
  {
    id: 'h-1',
    kind: 'STATUS',
    at: '2026-12-02T08:00:00.000Z',
    actorUserId: 'u-lead',
    actorName: 'Тимлид Дана',
    fromStatus: null,
    toStatus: 'ASSIGNED',
  },
  {
    id: 'c-1',
    kind: 'COMMENT',
    at: '2026-12-03T08:00:00.000Z',
    actorUserId: 'u-editor',
    actorName: 'Монтажёр Ерлан',
    body: 'Нужны исходники',
  },
];

function serve(task = taskFixture()) {
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([REEL_UNIT]))),
    http.get(`${API}/references/enums`, () => ok(TASK_ENUMS)),
    http.get(`${API}/tasks/t-1`, () => ok(task)),
    http.get(`${API}/tasks/t-1/submissions`, () =>
      ok(
        task.status === 'ASSIGNED'
          ? []
          : [version({ id: 's-1', seqNo: 1 }), version()],
      ),
    ),
    http.get(`${API}/tasks/t-1/timeline`, () => ok(timeline)),
  );
}

describe('карточка задачи', () => {
  it('исполнитель сдаёт работу: строка длительности на каждую штуку, секунды проверяются', async () => {
    let body: unknown;
    serve(taskFixture({ status: 'IN_PROGRESS', version: 4 }));
    server.use(
      http.post(`${API}/tasks/t-1/submit`, async ({ request }) => {
        body = await request.json();
        return ok(taskFixture({ status: 'ON_REVIEW' }));
      }),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-editor', ['task.execute']),
    });
    await user.click(
      await screen.findByRole('button', { name: 'Сдать работу' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Сдать работу' });
    // План задачи — 2 ролика: по умолчанию две строки длительности
    const first = within(dialog).getByLabelText(/Длительность 1-й/);
    const second = within(dialog).getByLabelText(/Длительность 2-й/);
    await user.type(
      within(dialog).getByLabelText(/Ссылки/),
      'https://drive.example/reels',
    );
    await user.type(first, '45');
    await user.type(second, '0');
    await user.click(within(dialog).getByRole('button', { name: 'Сдать' }));
    expect(
      await within(dialog).findByText('Секунды: целое число от 1 до 86400'),
    ).toBeVisible();
    expect(body).toBeUndefined();

    await user.clear(second);
    await user.type(second, '65');
    await user.click(within(dialog).getByRole('button', { name: 'Сдать' }));
    await vi.waitFor(() => {
      expect(body).toEqual({
        version: 4,
        result: null,
        links: ['https://drive.example/reels'],
        quantity: '2',
        items: [{ durationSeconds: 45 }, { durationSeconds: 65 }],
        fileIds: [],
      });
    });
  });

  it('проверяющий принимает последнюю версию: номер и количество видны до решения', async () => {
    let accepted: unknown;
    serve(taskFixture({ status: 'ON_REVIEW', version: 7 }));
    server.use(
      http.post(`${API}/tasks/t-1/accept`, async ({ request }) => {
        accepted = await request.json();
        return ok(taskFixture({ status: 'ACCEPTED' }));
      }),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-lead', ['task.review']),
    });
    // Версии и длительности в карточке
    expect(
      await screen.findByRole('heading', { name: 'Версия 2' }),
    ).toBeVisible();
    expect(screen.getAllByText(/Длительность: 0:45, 1:05/)).toHaveLength(2);
    expect(
      screen.queryByRole('button', { name: 'Сдать работу' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Принять' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Принять работу',
    });
    expect(await within(dialog).findByText(/Версия 2: 2 ролик/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Принять' }));
    await vi.waitFor(() => {
      expect(accepted).toEqual({ version: 7, comment: null });
    });
  });

  it('возврат требует комментарий; 409 оставляет текст и перечитывает задачу', async () => {
    let reads = 0;
    serve(taskFixture({ status: 'ON_REVIEW' }));
    server.use(
      http.get(`${API}/tasks/t-1`, () => {
        reads += 1;
        return ok(taskFixture({ status: 'ON_REVIEW' }));
      }),
      http.post(`${API}/tasks/t-1/rework`, () =>
        fail(409, 'VERSION_CONFLICT', 'Запись изменили. Обновите карточку'),
      ),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-lead', ['task.review']),
    });
    await user.click(
      await screen.findByRole('button', { name: 'Вернуть на доработку' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Вернуть на доработку',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Вернуть' }));
    expect(await within(dialog).findByText('Заполните поле')).toBeVisible();

    const before = reads;
    await user.type(within(dialog).getByLabelText(/Что исправить/), 'Звук');
    await user.click(within(dialog).getByRole('button', { name: 'Вернуть' }));
    expect(
      await within(dialog).findByText('Запись изменили. Обновите карточку'),
    ).toBeVisible();
    expect(within(dialog).getByLabelText(/Что исправить/)).toHaveValue('Звук');
    await vi.waitFor(() => {
      expect(reads).toBeGreaterThan(before);
    });
  });

  it('лента: статусы и комментарии; новый комментарий уходит на сервер', async () => {
    let comment: unknown;
    serve();
    server.use(
      http.post(`${API}/tasks/t-1/comments`, async ({ request }) => {
        comment = await request.json();
        return ok({}, 201);
      }),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-editor', ['task.execute']),
    });
    const feed = await screen.findByRole('list', { name: 'Лента задачи' });
    expect(within(feed).getByText('Нужны исходники')).toBeVisible();
    expect(within(feed).getByText(/Поставлена: Назначена/)).toBeVisible();
    // Назначенную задачу исполнитель начинает, сдать её ещё нельзя
    expect(screen.getByRole('button', { name: 'Начать' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Сдать работу' }),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Комментарий'), 'Принято, жду');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));
    await vi.waitFor(() => {
      expect(comment).toEqual({ body: 'Принято, жду' });
    });
  });

  it('задача по сделке показывает только название сделки, без ссылки на продажу', async () => {
    serve(
      taskFixture({
        projectId: null,
        dealId: 'deal-1',
        projectPeriodId: null,
        scopeItemId: null,
        assignmentId: null,
        plannedVolume: null,
        workUnitId: null,
        context: { id: 'deal-1', type: 'DEAL', title: 'Сделка «Альфа»' },
      }),
    );
    renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-editor', ['task.execute']),
    });
    expect(await screen.findByText('Сделка «Альфа»')).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Сделка «Альфа»' }),
    ).not.toBeInTheDocument();
  });
});
