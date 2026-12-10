import { createClientContact } from '../support/factories';
import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  projectActor,
  assignProject,
  signedProject,
} from '../support/projects';
import { workFixture, type EventView } from '../support/work';
describe('Календарь: стратсессии и ограниченные участники', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let ceo: ApiClient;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    ceo = (await salesActor(t, [Role.CEO])).api;
  });
  afterAll(async () => {
    await t.close();
  });
  const schedule = {
    title: 'Стратсессия',
    startsAt: '2026-12-10T14:00:00+05:00',
    endsAt: '2026-12-10T15:00:00+05:00',
    locationOrUrl: 'Переговорная',
  };
  it('маркетолог предлагает дату, CEO согласует; перенос требует нового согласования', async () => {
    const f = await workFixture(t, ops, accountant);
    const event = dataOf<EventView>(
      await f.owner.api
        .post('/events', {
          ...schedule,
          projectId: f.project.id,
          participants: [{ employeeId: f.worker.employee.id }],
        })
        .expect(201),
    );
    expect(event.status).toBe('PLANNED');
    await f.owner.api
      .post(`/events/${event.id}/complete`, { version: event.version })
      .expect(422);
    const approved = dataOf<EventView>(
      await ceo
        .post(`/events/${event.id}/approve`, { version: event.version })
        .expect(200),
    );
    expect(approved.status).toBe('CONFIRMED');
    expect(approved.approvedById).not.toBeNull();
    const renamed = dataOf<EventView>(
      await f.owner.api
        .patch(`/events/${event.id}`, {
          version: approved.version,
          title: 'Установочная стратсессия',
        })
        .expect(200),
    );
    expect(renamed.status).toBe('CONFIRMED');
    const moved = dataOf<EventView>(
      await f.owner.api
        .patch(`/events/${event.id}`, {
          version: renamed.version,
          startsAt: '2026-12-11T14:00:00+05:00',
          endsAt: '2026-12-11T15:00:00+05:00',
        })
        .expect(200),
    );
    expect(moved.status).toBe('PLANNED');
    expect(moved.approvedById).toBeNull();
    await ceo
      .post(`/events/${event.id}/approve`, { version: approved.version })
      .expect(409);
    const again = dataOf<EventView>(
      await f.owner.api
        .post(`/events/${event.id}/approve`, { version: moved.version })
        .expect(200),
    );
    const done = dataOf<EventView>(
      await f.owner.api
        .post(`/events/${event.id}/complete`, { version: again.version })
        .expect(200),
    );
    expect(done.status).toBe('COMPLETED');
    await ceo
      .patch(`/events/${event.id}`, {
        version: done.version,
        startsAt: '2026-12-20T10:00:00Z',
      })
      .expect(422);
    await f.worker.api.get(`/events/${event.id}`).expect(200);
    // Событие задач не ставит: в задачнике только системная задача пункта (ADR-28 D8)
    expect(
      await t.prisma.task.count({
        where: { projectId: f.project.id, type: { not: 'STRATEGY_SESSION' } },
      }),
    ).toBe(0);
  });
  it('календарь участника не открывает чужой проект и не даёт согласование', async () => {
    const f = await workFixture(t, ops, accountant);
    const guest = await projectActor(t, Role.PERFORMER);
    const event = dataOf<EventView>(
      await ceo
        .post('/events', {
          ...schedule,
          projectId: f.project.id,
          participants: [{ userId: guest.user.id }],
        })
        .expect(201),
    );
    await guest.api.get(`/projects/${f.project.id}`).expect(404);
    const body = dataOf<EventView>(
      await guest.api.get(`/events/${event.id}`).expect(200),
    );
    expect(body).not.toHaveProperty('parent');
    expect(body).not.toHaveProperty('client');
    await guest.api
      .post(`/events/${event.id}/approve`, { version: 1 })
      .expect(403);
    const another = await projectActor(t, Role.PERFORMER);
    await another.api.get(`/events/${event.id}`).expect(404);
    const cancelled = dataOf<EventView>(
      await ceo
        .post(`/events/${event.id}/cancel`, {
          version: event.version,
          reason: 'Перенесли на следующий месяц',
        })
        .expect(200),
    );
    expect(cancelled.status).toBe('CANCELLED');
  });
  it('опер. директор и тимлид не получают неописанных прав; направление задаёт необходимость стратсессии', async () => {
    const f = await workFixture(t, ops, accountant);
    await ops
      .post('/events', { ...schedule, projectId: f.project.id })
      .expect(403);
    const lead = await projectActor(t, Role.TEAM_LEAD);
    await assignProject(ops, f.project.id, lead);
    await lead.api
      .post('/events', { ...schedule, projectId: f.project.id })
      .expect(403);
    const adwave = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    await ceo
      .post('/events', { ...schedule, projectId: adwave.project.id })
      .expect(422);
    const inactive = await t.prisma.event.create({
      data: {
        type: 'OTHER',
        title: 'Будущий тип',
        projectId: f.project.id,
        clientId: (
          await t.prisma.project.findUniqueOrThrow({
            where: { id: f.project.id },
          })
        ).clientId,
        startsAt: new Date(schedule.startsAt),
        createdById: (
          await t.prisma.user.findFirstOrThrow({
            where: { roles: { some: { role: { code: 'CEO' } } } },
          })
        ).id,
        updatedById: f.owner.user.id,
      },
    });
    await ceo
      .post(`/events/${inactive.id}/approve`, { version: 1 })
      .expect(403);
  });
  it('проверяет однозначность участника и принадлежность контакта, всё откатывается при ошибке', async () => {
    const f = await workFixture(t, ops, accountant);
    const foreign = await signedProject(t, ops, accountant);
    const foreignProject = await t.prisma.project.findUniqueOrThrow({
      where: { id: foreign.project.id },
    });
    const contact = await createClientContact(
      t.prisma,
      foreignProject.clientId,
    );
    const count = await t.prisma.event.count();
    await ceo
      .post('/events', {
        ...schedule,
        projectId: f.project.id,
        participants: [
          { employeeId: f.worker.employee.id },
          { contactId: contact.id },
        ],
      })
      .expect(422);
    expect(await t.prisma.event.count()).toBe(count);
    await ceo
      .post('/events', {
        ...schedule,
        projectId: f.project.id,
        participants: [
          { employeeId: f.worker.employee.id, userId: f.worker.user.id },
        ],
      })
      .expect(422);
    await ceo
      .post('/events', {
        ...schedule,
        projectId: f.project.id,
        endsAt: '2026-12-10T08:00:00Z',
      })
      .expect(422);
  });
  it('календарь учитывает события, пересекающие границу дня, и отклоняет пустой диапазон', async () => {
    const f = await workFixture(t, ops, accountant);
    const event = dataOf<EventView>(
      await ceo
        .post('/events', {
          title: 'Длинная сессия',
          projectId: f.project.id,
          startsAt: '2026-12-10T18:00:00Z',
          endsAt: '2026-12-10T20:00:00Z',
        })
        .expect(201),
    );
    const calendar = dataOf<{ items: EventView[] }>(
      await f.owner.api
        .get(
          `/events?projectId=${f.project.id}&from=2026-12-10T19:00:00Z&to=2026-12-11T19:00:00Z`,
        )
        .expect(200),
    );
    expect(calendar.items.map((e) => e.id)).toEqual([event.id]);
    await f.owner.api
      .get('/events?from=2026-12-10T19:00:00Z&to=2026-12-10T19:00:00Z')
      .expect(422);
    await ceo
      .post('/events', {
        ...schedule,
        projectId: f.project.id,
        startsAt: '2026-12-02T08:00:00+99:99',
      })
      .expect(400);
  });
  it.each([Role.SALES_HEAD, Role.FINANCIER, Role.ACCOUNTANT, Role.ADMIN])(
    '%s не получает календарь по одному факту приглашения',
    async (role) => {
      const f = await workFixture(t, ops, accountant);
      const guest = await salesActor(t, [role]);
      const event = dataOf<EventView>(
        await ceo
          .post('/events', {
            ...schedule,
            projectId: f.project.id,
            participants: [{ userId: guest.user.id }],
          })
          .expect(201),
      );
      await guest.api.get(`/events/${event.id}`).expect(403);
    },
  );
});
