import { PrismaClient } from '@prisma/client';
import { createClientContact, createUser } from '../support/factories';
import { schemaWorkFixture } from '../support/work-schema';
import { type TestDatabase, createTestDatabase } from '../support/database';
describe('Календарь и чаты: целостность SQL', () => {
  let database: TestDatabase;
  let db: PrismaClient;
  beforeAll(async () => {
    database = await createTestDatabase();
    db = new PrismaClient({ datasourceUrl: database.url });
  });
  afterAll(async () => {
    await db.$disconnect();
    await database.drop();
  });
  const fixture = () => schemaWorkFixture(db);
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  async function event(f: Fixture) {
    return db.event.create({
      data: {
        projectId: f.project.id,
        clientId: f.project.clientId,
        type: 'STRATEGY_SESSION',
        title: 'Встреча',
        startsAt: new Date('2026-12-10T08:00:00Z'),
        createdById: f.author,
        updatedById: f.author,
      },
    });
  }
  it('событие закреплено за клиентом проекта, даты и приёмка не противоречат статусу', async () => {
    const f = await fixture();
    const other = await fixture();
    await expect(
      db.event.create({
        data: {
          projectId: f.project.id,
          clientId: other.project.clientId,
          type: 'STRATEGY_SESSION',
          title: 'Чужой клиент',
          startsAt: new Date(),
          createdById: f.author,
          updatedById: f.author,
        },
      }),
    ).rejects.toThrow('fk_events_project_client');
    const row = await event(f);
    await expect(
      db.event.update({
        where: { id: row.id },
        data: { endsAt: new Date('2026-01-01') },
      }),
    ).rejects.toThrow('ck_events_dates');
    await expect(
      db.event.update({ where: { id: row.id }, data: { status: 'COMPLETED' } }),
    ).rejects.toThrow('ck_events_approval');
  });
  it('участник имеет одну идентичность, контакт строго своего клиента', async () => {
    const f = await fixture();
    const other = await fixture();
    const row = await event(f);
    const contact = await createClientContact(db, other.project.clientId);
    await expect(
      db.eventParticipant.create({
        data: { eventId: row.id, userId: f.author, employeeId: f.employee.id },
      }),
    ).rejects.toThrow('ck_event_participants_single_person');
    await expect(
      db.eventParticipant.create({
        data: {
          eventId: row.id,
          contactId: contact.id,
          clientId: f.project.clientId,
        },
      }),
    ).rejects.toThrow('fk_event_participants_contact_client');
    await expect(
      db.eventParticipant.create({
        data: {
          eventId: row.id,
          contactId: contact.id,
          clientId: other.project.clientId,
        },
      }),
    ).rejects.toThrow('fk_event_participants_event_client');
  });
  it('завершённое событие и его участники сохраняются', async () => {
    const f = await fixture();
    const row = await event(f);
    const person = await db.eventParticipant.create({
      data: { eventId: row.id, employeeId: f.employee.id },
    });
    await db.event.update({
      where: { id: row.id },
      data: {
        status: 'CONFIRMED',
        approvedById: f.author,
        approvedAt: new Date(),
      },
    });
    await db.event.update({
      where: { id: row.id },
      data: { status: 'COMPLETED' },
    });
    await expect(
      db.eventParticipant.delete({ where: { id: person.id } }),
    ).rejects.toThrow();
    await expect(
      db.event.update({
        where: { id: row.id },
        data: { startsAt: new Date() },
      }),
    ).rejects.toThrow();
  });
  it('ссылка на чат требует источника, адреса, HTTPS и положительной версии', async () => {
    const f = await fixture();
    const base = {
      projectId: f.project.id,
      provider: 'TELEGRAM' as const,
      createdById: f.author,
      updatedById: f.author,
    };
    await expect(
      db.communicationChannel.create({ data: base }),
    ).rejects.toThrow('ck_channels_address');
    await expect(
      db.communicationChannel.create({
        data: { ...base, url: 'javascript:alert(1)' },
      }),
    ).rejects.toThrow('ck_channels_url');
    await expect(
      db.communicationChannel.create({
        data: { ...base, url: 'https://t.me/chat', version: 0 },
      }),
    ).rejects.toThrow('ck_channels_version');
    const row = await db.communicationChannel.create({
      data: { ...base, url: 'https://t.me/chat' },
    });
    await expect(
      db.communicationChannel.create({
        data: { ...base, url: 'https://t.me/second' },
      }),
    ).rejects.toThrow();
    const user = await createUser(db);
    await expect(
      db.communicationChannel.update({
        where: { id: row.id },
        data: { createdById: user.id },
      }),
    ).rejects.toThrow();
  });
});
