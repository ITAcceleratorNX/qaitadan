import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { projectFixture } from '../../test/project';
import {
  page,
  renderWithProviders,
  sessionWith,
  sessionWithGrants,
} from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';

const project = projectFixture();
const ENUMS = {
  projectStatus: [
    { code: 'TEAM_FORMING', labelRu: 'Формирование команды' },
    { code: 'PREPARATION', labelRu: 'Подготовка' },
    { code: 'ACTIVE', labelRu: 'В работе' },
    { code: 'ON_HOLD', labelRu: 'Приостановлен' },
    { code: 'COMPLETED', labelRu: 'Завершён' },
    { code: 'TERMINATED', labelRu: 'Расторгнут' },
  ],
};

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () =>
      ok(page([{ id: 'd-1', code: 'QAITADAN', name: 'Qaitadan' }])),
    ),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok(ENUMS)),
    http.get(`${API}/projects/${project.id}`, () => ok(project)),
    http.get(`${API}/projects`, () => ok(page([project]))),
  );
});

function open(route: string, permissions: Permission[]) {
  return renderWithProviders(<App />, {
    route,
    session: sessionWith(['references.read', ...permissions]),
  });
}

describe('проекты', () => {
  it('реестр ведёт в карточку проекта', async () => {
    open('/projects/list', ['project.read']);
    const link = await screen.findByRole('link', { name: project.name });
    expect(link).toHaveAttribute('href', `/projects/list/${project.id}`);
    expect(screen.getByText('Маркетолог Алия')).toBeVisible();
  });

  it('без project.write карточка только для чтения, подготовка видна', async () => {
    open(`/projects/list/${project.id}`, ['project.read']);
    expect(
      await screen.findByRole('heading', { name: 'Подготовка к работе' }),
    ).toBeVisible();
    const checks = screen.getByRole('region', { name: 'Подготовка к работе' });
    expect(within(checks).getByText('Проведена стратсессия')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Действия с проектом' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'История' })).toBeVisible();
  });

  it('смена статуса отправляет версию, отказ сервера остаётся в окне', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/projects/${project.id}/status`, async ({ request }) => {
        body = await request.json();
        return fail(
          422,
          'PROJECT_STRATEGY_SESSION_REQUIRED',
          'Сначала проведите стратсессию',
        );
      }),
    );
    const user = userEvent.setup();
    open(`/projects/list/${project.id}`, ['project.read', 'project.write']);
    await user.click(
      await screen.findByRole('button', { name: 'Действия с проектом' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Сменить статус' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Статус проекта',
    });
    await user.click(
      within(dialog).getByRole('button', { name: /Новый статус/ }),
    );
    await user.click(await screen.findByRole('option', { name: 'В работе' }));
    await user.click(
      within(dialog).getByRole('button', { name: 'Изменить статус' }),
    );
    expect(
      await within(dialog).findByText(/Сначала проведите стратсессию/),
    ).toBeVisible();
    expect(body).toEqual({ version: 3, status: 'ACTIVE' });
  });

  it('проект «для взятия» (распределение): без вкладок полной карточки', async () => {
    // Сервер отдаёт тимлиду версию и правила, но не поля полной карточки
    const handed = {
      id: project.id,
      name: project.name,
      client: project.client,
      directionId: project.directionId,
      status: project.status,
      startDate: project.startDate,
      endDate: project.endDate,
      version: project.version,
      rules: project.rules,
      latestPeriod: null,
    };
    server.use(http.get(`${API}/projects/${project.id}`, () => ok(handed)));
    open(`/projects/list/${project.id}`, [
      'project.read',
      'team.read',
      'project.distribution.read',
    ]);
    expect(
      await screen.findByRole('heading', { name: 'Общие данные' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('tab', { name: 'Команда' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('tab', { name: 'История' }),
    ).not.toBeInTheDocument();
  });

  it('у Adwave нет «Подготовки» среди статусов', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}`, () =>
        ok(
          projectFixture({
            rules: {
              requiresStrategySession: false,
              teamAssignmentMode: 'TEAM_LEADS',
              adwavePay: true,
            },
            strategySession: null,
          }),
        ),
      ),
    );
    const user = userEvent.setup();
    open(`/projects/list/${project.id}`, ['project.read', 'project.write']);
    await user.click(
      await screen.findByRole('button', { name: 'Действия с проектом' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Сменить статус' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Статус проекта',
    });
    await user.click(
      within(dialog).getByRole('button', { name: /Новый статус/ }),
    );
    expect(
      await screen.findByRole('option', { name: 'В работе' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('option', { name: 'Подготовка' }),
    ).not.toBeInTheDocument();
  });

  it('«Ожидают запуска»: причина видна, повтор с ручным окончанием', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/project-launches`, () =>
        ok(
          page([
            {
              dealId: 'deal-9',
              dealNumber: 9,
              dealTitle: 'Таргет для «Альфы»',
              clientId: 'c-9',
              clientName: 'Альфа',
              directionId: 'd-1',
              contractId: 'k-9',
              contractNumber: 'Д-9',
              signedOn: '2026-12-01',
              problems: [{ code: 'PROJECT_PERIOD_REQUIRED' }],
            },
          ]),
        ),
      ),
      http.post(`${API}/deals/deal-9/project`, async ({ request }) => {
        body = await request.json();
        return ok(projectFixture({ id: 'p-9' }), 201);
      }),
      http.get(`${API}/projects/p-9`, () => ok(projectFixture({ id: 'p-9' }))),
    );
    const user = userEvent.setup();
    open('/projects/launch', ['project.read', 'project.create']);
    expect(
      await screen.findByText('Нет срока: укажите окончание периода'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Запустить' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Окончание'), '2027-01-31');
    await user.click(within(dialog).getByRole('button', { name: 'Запустить' }));
    expect(
      await screen.findByRole('heading', { name: project.name }),
    ).toBeVisible();
    expect(body).toEqual({ endsOn: '2027-01-31' });
  });

  it('тимлид берёт проект «для взятия»: «Команда» со своими сотрудниками и «Назначить»', async () => {
    // Сервер отдаёт тимлиду карточку распределения с датой передачи, без полей полной карточки
    const handed = {
      id: project.id,
      name: project.name,
      client: project.client,
      directionId: project.directionId,
      status: project.status,
      startDate: project.startDate,
      endDate: project.endDate,
      version: project.version,
      rules: { ...project.rules, teamAssignmentMode: 'TEAM_LEADS' },
      handedOverAt: '2026-12-02T09:00:00Z',
      latestPeriod: null,
    };
    server.use(
      http.get(`${API}/projects/${project.id}`, () => ok(handed)),
      http.get(`${API}/projects/${project.id}/assignments`, () => ok(page([]))),
    );
    renderWithProviders(<App />, {
      route: `/projects/list/${project.id}?tab=team`,
      session: sessionWithGrants([
        { permission: 'references.read', scope: 'ALL', directionIds: null },
        { permission: 'project.read', scope: 'ASSIGNED', directionIds: null },
        { permission: 'team.read', scope: 'TEAM', directionIds: null },
        {
          permission: 'project.distribution.read',
          scope: 'ALL',
          directionIds: null,
        },
        {
          permission: 'project.target.assign',
          scope: 'ALL',
          directionIds: null,
        },
      ]),
    });
    expect(
      await screen.findByRole('button', { name: 'Назначить' }),
    ).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Команда' })).toBeVisible();
    expect(
      screen.queryByRole('tab', { name: 'История' }),
    ).not.toBeInTheDocument();
  });

  it('«Команда» не открывается проектом, видным только ссылкой', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}`, () =>
        ok({ id: project.id, contractId: 'c-1' }),
      ),
    );
    renderWithProviders(<App />, {
      route: `/projects/list/${project.id}`,
      session: sessionWithGrants([
        { permission: 'references.read', scope: 'ALL', directionIds: null },
        { permission: 'project.read', scope: 'ASSIGNED', directionIds: null },
        { permission: 'team.read', scope: 'TEAM', directionIds: null },
      ]),
    });
    expect(
      await screen.findByRole('heading', { name: 'Общие данные' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('tab', { name: 'Команда' }),
    ).not.toBeInTheDocument();
  });

  it('«Поставить задачу» участнику — только в своём проекте, не в проекте «для взятия»', async () => {
    server.use(http.get(`${API}/tasks`, () => ok(page([]))));
    const grants = sessionWithGrants([
      { permission: 'references.read', scope: 'ALL', directionIds: null },
      { permission: 'project.read', scope: 'ASSIGNED', directionIds: null },
      { permission: 'task.read', scope: 'PARTICIPANT', directionIds: null },
      { permission: 'task.create', scope: 'ASSIGNED', directionIds: null },
    ]);
    const handed = {
      id: project.id,
      name: project.name,
      client: project.client,
      directionId: project.directionId,
      status: project.status,
      startDate: project.startDate,
      endDate: project.endDate,
      version: project.version,
      rules: project.rules,
      latestPeriod: null,
    };
    server.use(http.get(`${API}/projects/${project.id}`, () => ok(handed)));
    const view = renderWithProviders(<App />, {
      route: `/projects/list/${project.id}?tab=tasks`,
      session: grants,
    });
    expect(
      await screen.findByRole('heading', { name: 'Задачи' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Поставить задачу' }),
    ).not.toBeInTheDocument();
    view.unmount();

    server.use(http.get(`${API}/projects/${project.id}`, () => ok(project)));
    renderWithProviders(<App />, {
      route: `/projects/list/${project.id}?tab=tasks`,
      session: grants,
    });
    expect(
      await screen.findByRole('button', { name: 'Поставить задачу' }),
    ).toBeVisible();
  });

  it('стратсессия вне своей области: статус виден, «Запись не найдена» — нет', async () => {
    let served = false;
    server.use(
      http.get(`${API}/projects/${project.id}`, () =>
        ok({
          ...project,
          strategySession: {
            ...project.strategySession,
            status: 'SCHEDULED',
            eventId: 'ev-1',
          },
        }),
      ),
      http.get(`${API}/events/ev-1`, () => {
        served = true;
        return fail(404, 'NOT_FOUND', 'Запись не найдена');
      }),
      http.get(`${API}/events`, () => ok(page([]))),
    );
    open(`/projects/list/${project.id}?tab=strategy`, [
      'project.read',
      'event.read',
    ]);
    expect(await screen.findByText('Назначена')).toBeVisible();
    await waitFor(() => {
      expect(served).toBe(true);
    });
    // Ответ 404 успевает дойти до экрана
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText('Запись не найдена')).not.toBeInTheDocument();
  });
});
