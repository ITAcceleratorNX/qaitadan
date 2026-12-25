import { fireEvent, screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type {
  EventResponse,
  Permission,
  TaskSubmissionResponse,
  TaskTimelineEntryResponse,
} from '../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';
import { REEL_UNIT, TASK_ENUMS, taskFixture } from '../../test/task';

const sessionOf = (
  employeeId: string,
  permissions: Permission[],
  userId?: string,
) => {
  const session = sessionWith(['references.read', 'task.read', ...permissions]);
  session.user.employeeId = employeeId;
  // Постановщик задачи из taskFixture — u-lead: только ему доступны его действия
  if (userId) session.user.id = userId;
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
  onBehalfReason: null,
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
    http.get(`${API}/events`, () => ok(page([]))),
  );
}

const SESSION_USER = '00000000-0000-4000-8000-000000000001';
const shoot = (overrides: Partial<EventResponse> = {}): EventResponse => ({
  id: 'ev-shoot',
  title: 'Выезд: съёмка',
  type: 'SHOOT',
  status: 'PLANNED',
  projectId: 'p-1',
  projectName: 'Проект',
  projectLinked: true,
  dealId: null,
  startsAt: '2026-12-08T05:00:00.000Z',
  endsAt: '2026-12-08T08:00:00.000Z',
  allDay: false,
  startsOn: null,
  endsOn: null,
  locationOrUrl: 'Абая 10',
  taskId: 't-1',
  approverUserId: SESSION_USER,
  approvedById: null,
  approvedAt: null,
  cancelReason: null,
  version: 3,
  createdById: 'u-editor',
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
  participants: [
    {
      id: 'pt-1',
      userId: SESSION_USER,
      employeeId: null,
      contactId: null,
      name: 'SMM Айгуль',
    },
  ],
  ...overrides,
});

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

  it('постановщик сдаёт за исполнителя без учётной записи: основание обязательно, файлов нет', async () => {
    let body: unknown;
    serve(
      taskFixture({
        status: 'ASSIGNED',
        assigneeHasAccount: false,
        workUnitId: null,
        plannedVolume: null,
        scopeItemId: null,
      }),
    );
    server.use(
      http.post(`${API}/tasks/t-1/submit-on-behalf`, async ({ request }) => {
        body = await request.json();
        return ok(taskFixture({ status: 'ON_REVIEW' }));
      }),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-lead', ['task.review'], 'u-lead'),
    });
    await user.click(
      await screen.findByRole('button', { name: 'Сдать за исполнителя' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Сдать за исполнителя',
    });
    expect(within(dialog).queryByLabelText(/Файлы/)).toBeNull();
    await user.type(
      within(dialog).getByLabelText(/Ссылки/),
      'https://drive.example/reels',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сдать' }));
    expect(
      await within(dialog).findByText('Укажите, почему сдаёте за исполнителя'),
    ).toBeVisible();
    await user.type(
      within(dialog).getByLabelText(/Почему сдаёте/),
      'Прислал в Telegram',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сдать' }));
    await vi.waitFor(() => {
      expect(body).toEqual({
        version: 1,
        result: null,
        links: ['https://drive.example/reels'],
        onBehalfReason: 'Прислал в Telegram',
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
      session: sessionOf('e-lead', ['task.review'], 'u-lead'),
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
      session: sessionOf('e-lead', ['task.review'], 'u-lead'),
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
        context: {
          id: 'deal-1',
          type: 'DEAL',
          title: 'Сделка «Альфа»',
          linked: false,
        },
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

  it('выезд: исполнитель назначает его, согласующий видит кнопку и согласует', async () => {
    let scheduled: unknown;
    let approved: unknown;
    serve(taskFixture({ status: 'IN_PROGRESS' }));
    server.use(
      http.put(`${API}/tasks/t-1/shoot`, async ({ request }) => {
        scheduled = await request.json();
        return ok(shoot());
      }),
    );
    const { user, unmount } = renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-editor', ['task.execute']),
    });
    expect(await screen.findByText('Выезд не назначен')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Назначить выезд' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Назначить выезд',
    });
    // Дата и время — отдельные поля (DateTimeInput)
    fireEvent.change(within(dialog).getByLabelText(/^Начало( \*)?$/), {
      target: { value: '2026-12-08' },
    });
    fireEvent.change(within(dialog).getByLabelText('Начало: время'), {
      target: { value: '10:00' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Назначить' }));
    await vi.waitFor(() => {
      expect(scheduled).toMatchObject({
        startsAt: '2026-12-08T10:00:00+05:00',
      });
    });
    expect(scheduled).not.toHaveProperty('version');
    expect(scheduled).not.toHaveProperty('approverUserId');
    unmount();

    serve(taskFixture({ status: 'IN_PROGRESS' }));
    server.use(
      http.get(`${API}/events`, () => ok(page([shoot()]))),
      http.post(`${API}/events/ev-shoot/approve-shoot`, async ({ request }) => {
        approved = await request.json();
        return ok(shoot({ status: 'CONFIRMED' }));
      }),
    );
    const second = renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-smm', ['event.read']),
    });
    expect(await screen.findByText('Согласует: SMM Айгуль')).toBeVisible();
    await second.user.click(
      screen.getByRole('button', { name: 'Согласовать выезд' }),
    );
    await vi.waitFor(() => {
      expect(approved).toEqual({ version: 3 });
    });
  });

  it('выезд: постановщик отменяет его с причиной', async () => {
    let cancelled: unknown;
    serve(taskFixture({ status: 'IN_PROGRESS', assignerUserId: SESSION_USER }));
    server.use(
      http.get(`${API}/events`, () =>
        ok(page([shoot({ status: 'CANCELLED', id: 'ev-old' }), shoot()])),
      ),
      http.post(`${API}/tasks/t-1/shoot/cancel`, async ({ request }) => {
        cancelled = await request.json();
        return ok(shoot({ status: 'CANCELLED', cancelReason: 'Дождь' }));
      }),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-lead', ['task.review']),
    });
    await user.click(
      await screen.findByRole('button', { name: 'Отменить выезд' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Отменить выезд',
    });
    await user.type(within(dialog).getByLabelText(/Причина/), 'Дождь');
    await user.click(
      within(dialog).getByRole('button', { name: 'Отменить выезд' }),
    );
    await vi.waitFor(() => {
      expect(cancelled).toEqual({ version: 3, reason: 'Дождь' });
    });
  });

  it('постановщик выбыл — директор берёт задачу себе', async () => {
    serve(taskFixture({ status: 'ON_REVIEW', version: 3, canTakeOver: true }));
    const sent = vi.fn();
    server.use(
      http.post(`${API}/tasks/t-1/reassign-assigner`, async ({ request }) => {
        sent(await request.json());
        return ok(taskFixture({ status: 'ON_REVIEW', version: 4 }));
      }),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/tasks/t-1',
      session: sessionOf('e-ops', ['task.reassign']),
    });
    const name = 'Стать постановщиком';
    await user.click(await screen.findByRole('button', { name }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name }),
    );
    await vi.waitFor(() => {
      expect(sent).toHaveBeenCalledWith({
        version: 3,
        assignerUserId: SESSION_USER,
      });
    });
  });
});
