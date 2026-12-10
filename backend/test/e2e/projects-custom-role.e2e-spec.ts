import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { createRole, loginWithRole } from '../support/role-settings';
import { salesActor } from '../support/sales';
import {
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';

/**
 * Настраиваемые роли только из ресурсов проектов (CLAUDE.md, ADR-26): раздел открывается
 * правами из каталога, а не кодом роли; каждый ресурс добавляет ровно свою часть.
 */
describe('Проекты: настраиваемая роль из ресурсов раздела', () => {
  let t: TestApp;
  let ops: ApiClient;
  let ceo: ApiClient;
  let accountant: ApiClient;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    ceo = (await salesActor(t, [Role.CEO])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });
  const roleWith = async (
    grants: { resource: string; level: string; scope: string }[],
  ) => (await loginWithRole(t, (await createRole(ceo, { grants })).id)).api;

  it('«Проекты: просмотр» открывает карточку, но не команду, объёмы, события и правку', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const reader = await roleWith([
      { resource: 'projects', level: 'READ', scope: 'ALL' },
    ]);
    const card = dataOf<{ id: string; name: string }>(
      await reader.get(`/projects/${project.id}`).expect(200),
    );
    expect(card).toMatchObject({ id: project.id, name: project.name });
    const list = dataOf<{ items: { id: string }[] }>(
      await reader
        .get(`/projects?q=${encodeURIComponent(project.name)}`)
        .expect(200),
    );
    expect(list.items.map(({ id }) => id)).toContain(project.id);
    await reader.get(`/projects/${project.id}/history`).expect(200);
    await reader.get(`/projects/${project.id}/assignments`).expect(403);
    await reader.get(`/projects/${project.id}/scope-items`).expect(403);
    await reader.get(`/events?projectId=${project.id}`).expect(403);
    await reader.get('/preliminary-teams').expect(403);
    await reader
      .patch(`/projects/${project.id}`, { version: 1, name: 'Правка' })
      .expect(403);
  });

  it('«Состав команды» добавляет команду без ставок; «События» — календарь проекта', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const member = await projectActor(t, Role.PERFORMER);
    await assignProject(ops, project.id, member);
    const team = await roleWith([
      { resource: 'projects', level: 'READ', scope: 'ALL' },
      { resource: 'team', level: 'READ', scope: 'ALL' },
    ]);
    const rows = dataOf<{ items: Record<string, unknown>[] }>(
      await team.get(`/projects/${project.id}/assignments`).expect(200),
    ).items;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ employeeId: member.employee.id });
    // Ставки — только с compensation.read: полей нет совсем
    expect(rows[0]).not.toHaveProperty('paymentTerm');
    expect(rows[0]).not.toHaveProperty('rateStatus');
    await team
      .post(`/projects/${project.id}/assignments`, {
        version: 1,
        employeeId: member.employee.id,
        projectRoleId: member.projectRole.id,
      })
      .expect(403);

    const calendar = await roleWith([
      { resource: 'projects', level: 'READ', scope: 'ALL' },
      { resource: 'events', level: 'READ', scope: 'ALL' },
    ]);
    await calendar.get(`/events?projectId=${project.id}`).expect(200);
    await calendar
      .post('/events', {
        title: 'Стратсессия',
        projectId: project.id,
        startsAt: '2026-12-10T14:00:00+05:00',
      })
      .expect(403);
  });
});
