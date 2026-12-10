import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type ProjectView,
  projectActor,
  signedProject,
} from '../support/projects';
import { type EventView, workFixture } from '../support/work';

interface StrategySession {
  status: 'REQUIRED' | 'SCHEDULED' | 'HELD';
  ownerUserId: string;
  eventId: string | null;
  heldAt: string | null;
  heldById: string | null;
}
interface CalendarEvent extends EventView {
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  startsOn: string | null;
  endsOn: string | null;
}

/** Стратсессия как пункт проекта и календарь (ТЗ проектов §6–8, ADR-27 D8–D9). */
describe('Проекты: стратсессия и календарь', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let ceo: { api: ApiClient; user: { id: string } };
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    ceo = await salesActor(t, [Role.CEO]);
  });
  afterAll(async () => {
    await t.close();
  });
  const session = async (projectId: string) =>
    dataOf<ProjectView & { strategySession: StrategySession | null }>(
      await ops.get(`/projects/${projectId}`).expect(200),
    ).strategySession;
  const timed = {
    title: 'Стратсессия',
    startsAt: '2026-12-10T14:00:00+05:00',
    endsAt: '2026-12-10T16:00:00+05:00',
  };

  it('пункт появляется с ответственным, участники подставляются, событие одно', async () => {
    const f = await workFixture(t, ops, accountant);
    expect(await session(f.project.id)).toEqual({
      status: 'REQUIRED',
      ownerUserId: f.owner.user.id,
      eventId: null,
      heldAt: null,
      heldById: null,
    });
    const event = dataOf<CalendarEvent>(
      await f.owner.api
        .post('/events', { ...timed, projectId: f.project.id })
        .expect(201),
    );
    const invited = event.participants.map((p) => p.userId);
    expect(invited).toEqual(
      expect.arrayContaining([f.owner.user.id, ceo.user.id]),
    );
    // Календарю хватает ответа: имена участников и название проекта
    const { fullName } = await t.prisma.user.findUniqueOrThrow({
      where: { id: f.owner.user.id },
    });
    expect(event).toMatchObject({ projectName: f.project.name });
    expect(event.participants).toContainEqual(
      expect.objectContaining({ userId: f.owner.user.id, name: fullName }),
    );
    expect(await session(f.project.id)).toMatchObject({
      status: 'SCHEDULED',
      eventId: event.id,
    });
    const second = await f.owner.api
      .post('/events', { ...timed, projectId: f.project.id })
      .expect(409);
    expect(errorOf(second).code).toBe('STRATEGY_SESSION_EXISTS');

    // Отмена возвращает пункт к назначению, следующая попытка — новое событие
    await f.owner.api
      .post(`/events/${event.id}/cancel`, {
        version: event.version,
        reason: 'Клиент заболел',
      })
      .expect(200);
    expect(await session(f.project.id)).toMatchObject({
      status: 'REQUIRED',
      eventId: null,
    });
    const next = dataOf<CalendarEvent>(
      await f.owner.api
        .post('/events', { ...timed, projectId: f.project.id })
        .expect(201),
    );
    const approved = dataOf<CalendarEvent>(
      await ceo.api
        .post(`/events/${next.id}/approve`, { version: next.version })
        .expect(200),
    );
    await f.owner.api
      .post(`/events/${next.id}/complete`, { version: approved.version })
      .expect(200);
    expect(await session(f.project.id)).toMatchObject({
      status: 'HELD',
      eventId: next.id,
      heldById: f.owner.user.id,
    });
    const audit = await t.prisma.auditLog.count({
      where: { entityType: 'ProjectStrategySession', entityId: f.project.id },
    });
    expect(audit).toBeGreaterThanOrEqual(4);
  });

  it('смена ответственного до проведения меняет организатора', async () => {
    const f = await workFixture(t, ops, accountant);
    const other = await projectActor(t, Role.OPERATIONS_MARKETER);
    const current = dataOf<ProjectView>(
      await ops.get(`/projects/${f.project.id}`).expect(200),
    );
    // Список для выбора — те же люди, которых примет сохранение
    const options = dataOf<{ id: string }[]>(
      await ops
        .get(`/projects/${f.project.id}/responsible-candidates`)
        .expect(200),
    ).map((u) => u.id);
    expect(options).toEqual(
      expect.arrayContaining([f.owner.user.id, other.user.id]),
    );
    expect(options).not.toContain(f.worker.user.id);
    await ops
      .patch(`/projects/${f.project.id}`, {
        version: current.version,
        responsibleUserId: other.user.id,
      })
      .expect(200);
    expect(await session(f.project.id)).toMatchObject({
      status: 'REQUIRED',
      ownerUserId: other.user.id,
    });
  });

  it('Adwave: пункта нет, стратсессию не назначить', async () => {
    const { project } = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    expect(await session(project.id)).toBeNull();
    const response = await ceo.api
      .post('/events', { ...timed, projectId: project.id })
      .expect(422);
    expect(errorOf(response).code).toBe('STRATEGY_SESSION_NOT_REQUIRED');
  });

  it('событие на целый день: дни в поясе Алматы, перенос тем же способом', async () => {
    const f = await workFixture(t, ops, accountant);
    await f.owner.api
      .post('/events', {
        title: 'Выездная стратсессия',
        projectId: f.project.id,
        startsAt: '2026-12-15T05:00:00Z',
        startsOn: '2026-12-15',
      })
      .expect(422);
    const event = dataOf<CalendarEvent>(
      await f.owner.api
        .post('/events', {
          title: 'Выездная стратсессия',
          projectId: f.project.id,
          allDay: true,
          startsOn: '2026-12-15',
          endsOn: '2026-12-16',
        })
        .expect(201),
    );
    expect(event).toMatchObject({
      allDay: true,
      startsOn: '2026-12-15',
      endsOn: '2026-12-16',
      startsAt: '2026-12-14T19:00:00.000Z',
      endsAt: '2026-12-16T19:00:00.000Z',
    });
    const approved = dataOf<CalendarEvent>(
      await ceo.api
        .post(`/events/${event.id}/approve`, { version: event.version })
        .expect(200),
    );
    // Сдвиг последнего дня — тот же способ, начало остаётся, согласование сбрасывается
    const moved = dataOf<CalendarEvent>(
      await f.owner.api
        .patch(`/events/${event.id}`, {
          version: approved.version,
          endsOn: '2026-12-17',
        })
        .expect(200),
    );
    expect(moved).toMatchObject({
      allDay: true,
      startsOn: '2026-12-15',
      endsOn: '2026-12-17',
      status: 'PLANNED',
    });
    // Переход на точное время
    const exact = dataOf<CalendarEvent>(
      await f.owner.api
        .patch(`/events/${event.id}`, {
          version: moved.version,
          allDay: false,
          startsAt: '2026-12-15T10:00:00+05:00',
          endsAt: '2026-12-15T12:00:00+05:00',
        })
        .expect(200),
    );
    expect(exact).toMatchObject({
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: '2026-12-15T05:00:00.000Z',
    });
    // В обход API событие на целый день без конца не сохранить
    await expect(
      t.prisma.$executeRaw`
        UPDATE events SET all_day = true, ends_at = NULL WHERE id = ${event.id}::uuid
      `,
    ).rejects.toThrow();
  });

  it('календарь «мои события»: только где пользователь участник', async () => {
    const f = await workFixture(t, ops, accountant);
    const mine = dataOf<CalendarEvent>(
      await f.owner.api
        .post('/events', { ...timed, projectId: f.project.id })
        .expect(201),
    );
    const g = await workFixture(t, ops, accountant);
    const notMine = dataOf<CalendarEvent>(
      await g.owner.api
        .post('/events', {
          ...timed,
          projectId: g.project.id,
          participants: [{ userId: g.owner.user.id }],
        })
        .expect(201),
    );
    const ids = async (query: string) =>
      dataOf<{ items: CalendarEvent[] }>(
        await ceo.api.get(`/events?limit=100&${query}`).expect(200),
      ).items.map((e) => e.id);
    const window = 'from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z';
    expect(await ids(window)).toEqual(
      expect.arrayContaining([mine.id, notMine.id]),
    );
    const own = await ids(`${window}&participant=me`);
    expect(own).toContain(mine.id);
    expect(own).not.toContain(notMine.id);
    // Исполнитель по карточке сотрудника
    await f.owner.api
      .post(`/events/${mine.id}/participants`, {
        version: mine.version,
        employeeId: f.worker.employee.id,
      })
      .expect(200);
    const workerOwn = dataOf<{ items: CalendarEvent[] }>(
      await f.worker.api.get('/events?participant=me').expect(200),
    ).items.map((e) => e.id);
    expect(workerOwn).toEqual([mine.id]);
  });
});
