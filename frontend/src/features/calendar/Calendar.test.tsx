import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import type { EventResponse, Permission } from '../../shared/api/schema';
import { projectFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';

const ENUMS = {
  eventStatus: [
    { code: 'PLANNED', labelRu: 'Предложена дата' },
    { code: 'CONFIRMED', labelRu: 'Дата согласована' },
  ],
};
const event = (overrides: Partial<EventResponse> = {}): EventResponse => ({
  id: 'ev-1',
  title: 'Стратсессия',
  type: 'STRATEGY_SESSION',
  status: 'PLANNED',
  projectId: 'project-1',
  projectName: 'SMM для «Альфы»',
  projectLinked: true,
  dealId: null,
  startsAt: '2026-12-10T09:00:00.000Z',
  endsAt: '2026-12-10T11:00:00.000Z',
  allDay: false,
  startsOn: null,
  endsOn: null,
  locationOrUrl: 'Офис',
  taskId: null,
  approverUserId: null,
  approvedById: null,
  approvedAt: null,
  cancelReason: null,
  version: 1,
  createdById: 'u-1',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  participants: [
    {
      id: 'pt-1',
      userId: 'u-1',
      employeeId: null,
      contactId: null,
      name: 'Маркетолог Айгерим',
    },
    {
      id: 'pt-2',
      userId: 'u-ceo',
      employeeId: null,
      contactId: null,
      name: 'CEO Нурлан',
    },
  ],
  ...overrides,
});

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T06:00:00Z'));
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok(ENUMS)),
  );
});
afterEach(() => {
  vi.useRealTimers();
});

const permissions = (extra: Permission[] = []) =>
  sessionWith(['references.read', 'event.read', ...extra]);

describe('календарь', () => {
  it('неделя: свои события по дням, запрос с participant=me и границами недели', async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/events`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return ok(page([event()]));
      }),
    );
    renderWithProviders(<App />, {
      route: '/calendar',
      session: permissions(),
    });
    expect(
      await screen.findByRole('button', { name: 'Стратсессия' }),
    ).toBeVisible();
    expect(screen.getByText('14:00–16:00')).toBeVisible();
    expect(screen.getByText('SMM для «Альфы»')).toBeVisible();
    expect(screen.getByText('07.12.2026 — 13.12.2026')).toBeVisible();
    expect(queries[0]?.get('participant')).toBe('me');
    expect(queries[0]?.get('from')).toBe('2026-12-07T00:00:00+05:00');
    expect(queries[0]?.get('to')).toBe('2026-12-14T00:00:00+05:00');
  });

  it('«Только мои» снят — запрос без participant', async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/events`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return ok(page([]));
      }),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(<App />, {
      route: '/calendar',
      session: permissions(),
    });
    expect(await screen.findByText('Событий нет')).toBeVisible();
    await user.click(screen.getByLabelText('Только мои'));
    await screen.findByText('В этот период событий нет.');
    expect(queries.at(-1)?.has('participant')).toBe(false);
  });

  it('событие: участники по именам, согласование с версией', async () => {
    let approved: unknown;
    server.use(
      http.get(`${API}/events`, () => ok(page([event()]))),
      http.get(`${API}/events/ev-1`, () =>
        ok(approved ? event({ status: 'CONFIRMED', version: 2 }) : event()),
      ),
      http.post(`${API}/events/ev-1/approve`, async ({ request }) => {
        approved = await request.json();
        return ok(event({ status: 'CONFIRMED', version: 2 }));
      }),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(<App />, {
      route: '/calendar',
      session: permissions(['strategy_session.write']),
    });
    await user.click(
      await screen.findByRole('button', { name: 'Стратсессия' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('CEO Нурлан')).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: 'Согласовать дату' }),
    );
    expect(
      await within(dialog).findByRole('button', {
        name: 'Отметить проведённой',
      }),
    ).toBeVisible();
    expect(approved).toEqual({ version: 1 });
  });
});

describe('вкладка «Стратсессия»', () => {
  it('пункт ждёт даты: назначение отправляет время по Алматы', async () => {
    const project = projectFixture({
      strategySession: {
        status: 'REQUIRED',
        ownerUserId: 'u-1',
        eventId: null,
        heldAt: null,
        heldById: null,
      },
    });
    let created: unknown;
    server.use(
      http.get(`${API}/projects/${project.id}`, () => ok(project)),
      http.get(`${API}/events`, () =>
        ok(
          page([
            event({
              id: 'ev-0',
              status: 'CANCELLED',
              cancelReason: 'Клиент заболел',
            }),
          ]),
        ),
      ),
      http.post(`${API}/events`, async ({ request }) => {
        created = await request.json();
        return ok(event(), 201);
      }),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(<App />, {
      route: `/projects/list/${project.id}?tab=strategy`,
      session: permissions(['project.read', 'strategy_session.write']),
    });
    expect(await screen.findByText('Нужно назначить')).toBeVisible();
    expect(await screen.findByText('Клиент заболел')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Назначить' }));
    const dialog = await screen.findByRole('dialog');
    // Дата и время — отдельные поля (DateTimeInput)
    fireEvent.change(within(dialog).getByLabelText(/^Начало( \*)?$/), {
      target: { value: '2026-12-10' },
    });
    fireEvent.change(within(dialog).getByLabelText('Начало: время'), {
      target: { value: '14:00' },
    });
    await user.click(
      within(dialog).getByRole('button', { name: 'Предложить дату' }),
    );
    await screen.findByText('Дата предложена');
    expect(created).toEqual({
      projectId: project.id,
      title: 'Стратсессия',
      locationOrUrl: null,
      allDay: false,
      startsAt: '2026-12-10T14:00:00+05:00',
      endsAt: null,
    });
  });
});
