import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type ProjectView,
  type ScopeView,
  type AssignmentView,
  projectActor,
  signedProject,
  assignProject,
  allocate,
} from '../support/projects';
describe('Проекты: права, свои объёмы и мгновенный отзыв', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });
  it.each(Object.values(Role))(
    '%s: чужие проекты не раскрывают поля других ролей',
    async (role) => {
      const { project } = await signedProject(t, ops, accountant);
      const actor = await salesActor(t, [role]);
      const full = role === Role.CEO || role === Role.OPERATIONS_DIRECTOR;
      const link = role === Role.FINANCIER || role === Role.ACCOUNTANT;
      const scoped = (
        [
          Role.TEAM_LEAD,
          Role.OPERATIONS_MARKETER,
          Role.PERFORMER,
        ] as readonly Role[]
      ).includes(role);
      const response = await actor.api
        .get(`/projects/${project.id}`)
        .expect(full || link ? 200 : scoped ? 404 : 403);
      if (full) {
        const found = dataOf<{ items: { id: string }[] }>(
          await actor.api
            .get(`/projects?q=${encodeURIComponent(project.name)}`)
            .expect(200),
        );
        expect(found.items.map((p) => p.id)).toContain(project.id);
      }
      if (link) {
        expect(dataOf<object>(response)).toEqual({
          id: project.id,
          contractId: project.contractId,
        });
        expect(
          dataOf<{ items: object[] }>(
            await actor.api.get('/projects?q=Объём').expect(200),
          ).items,
        ).toEqual([]);
        await actor.api.get(`/projects/${project.id}/periods`).expect(403);
      }
      if (role !== Role.OPERATIONS_DIRECTOR)
        await actor.api
          .patch(`/projects/${project.id}`, {
            version: 1,
            name: 'Чужая правка',
          })
          .expect(403);
    },
  );
  it('исполнитель видит свои объёмы, а замена сохраняет историю и сразу закрывает прежний доступ', async () => {
    const { project, deal, contract, client } = await signedProject(
      t,
      ops,
      accountant,
    );
    const old = await projectActor(t, Role.PERFORMER);
    const other = await projectActor(t, Role.PERFORMER);
    const next = await projectActor(t, Role.PERFORMER);
    const a = await assignProject(ops, project.id, old);
    const b = await assignProject(ops, project.id, other);
    const item = project.latestPeriod.items.find(
      (i) => i.name === 'Объём проекта',
    );
    if (!item) throw new Error('No item');
    await allocate(ops, project.id, item.id, a.id, '2').then((r) => {
      expect(r.status).toBe(200);
    });
    await allocate(ops, project.id, item.id, b.id, '6').then((r) => {
      expect(r.status).toBe(200);
    });
    await allocate(ops, project.id, item.id, b.id, '6.001').then((r) => {
      expect(r.status).toBe(422);
    });
    const own = dataOf<{ items: ScopeView[]; meta: { total: number } }>(
      await old.api.get(`/projects/${project.id}/scope-items`).expect(200),
    );
    expect(own.meta.total).toBe(1);
    expect(own.items[0]).toMatchObject({
      plannedVolume: '2',
      completedVolume: '0',
    });
    expect(own.items[0]).not.toHaveProperty('unitPrice');
    const version = dataOf<{ items: { volume: string; unitPrice?: string }[] }>(
      await old.api
        .get(`/contract-versions/${contract.currentVersionId}`)
        .expect(200),
    );
    expect(version.items).toHaveLength(1);
    expect(version.items[0]?.volume).toBe('2');
    expect(version.items[0]).not.toHaveProperty('unitPrice');
    expect(
      dataOf<object>(await old.api.get(`/clients/${client.id}`).expect(200)),
    ).toEqual({ id: client.id, name: client.name });
    const replacement = dataOf<AssignmentView>(
      await ops
        .post(`/project-assignments/${a.id}/replace`, {
          version: a.version,
          employeeId: next.employee.id,
          projectRoleId: next.projectRole.id,
          comment: 'Ушёл в другой проект',
        })
        .expect(200),
    );
    const history = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: a.id },
    });
    expect(history).toMatchObject({
      endReason: 'REPLACED',
      endComment: 'Ушёл в другой проект',
      replacedByAssignmentId: replacement.id,
      validTo: new Date('2026-12-02'),
    });
    await old.api.get(`/projects/${project.id}`).expect(404);
    await old.api.get(`/clients/${client.id}`).expect(404);
    await old.api.get(`/contracts/${contract.id}`).expect(404);
    await old.api.get('/auth/me').expect(200);
    await allocate(ops, project.id, item.id, replacement.id, '2').then((r) => {
      expect(r.status).toBe(200);
    });
    await next.api.get(`/projects/${project.id}`).expect(200);
    await ops
      .post(`/project-assignments/${replacement.id}/end`, {
        version: replacement.version,
        reason: 'REMOVED',
      })
      .expect(200);
    await next.api.get(`/projects/${project.id}`).expect(404);
    expect(
      await t.prisma.projectAssignment.count({
        where: { projectId: project.id },
      }),
    ).toBe(3);
    expect(
      (await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } }))
        .status,
    ).toBe('WON');
  });
  it('контакты команды видит назначенный маркетолог; направления и отзыв роли проверяются со старым токеном', async () => {
    const { project, client } = await signedProject(t, ops, accountant);
    const marketer = await projectActor(t, Role.OPERATIONS_MARKETER);
    const worker = await projectActor(t, Role.PERFORMER);
    await assignProject(ops, project.id, marketer);
    await assignProject(ops, project.id, worker);
    const contacts = dataOf<{
      email: string | null;
      phone: string | null;
      notes?: string | null;
    }>(await marketer.api.get(`/employees/${worker.employee.id}`).expect(200));
    expect(contacts.email).toBe('project-member@test.local');
    expect(contacts.notes).toBeNull();
    const otherDirection = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    await t.prisma.projectAssignment.create({
      data: {
        projectId: otherDirection.project.id,
        employeeId: marketer.employee.id,
        projectRoleId: marketer.projectRole.id,
        stage: 'CONFIRMED',
        validFrom: new Date('2026-12-01'),
      },
    });
    await marketer.api
      .get(`/projects/${otherDirection.project.id}`)
      .expect(404);
    const admin = (await salesActor(t, [Role.ADMIN])).api;
    await admin
      .put(`/users/${marketer.user.id}/roles`, {
        roles: [
          {
            roleId: t.roles.OPERATIONS_MARKETER,
            directionIds: [t.directions.ADWAVE],
          },
        ],
      })
      .expect(200);
    await marketer.api.get(`/projects/${project.id}`).expect(404);
    await marketer.api.get(`/clients/${client.id}`).expect(404);
    const hidden = dataOf<{ email: string | null }>(
      await marketer.api.get(`/employees/${worker.employee.id}`).expect(200),
    );
    expect(hidden.email).toBeNull();
  });
  it('тимлид видит краткую очередь после передачи, назначает только своего таргетолога и получает участие', async () => {
    const { project } = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    const lead = await projectActor(t, Role.TEAM_LEAD, {
      directionId: t.directions.ADWAVE,
    });
    const own = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: 'TARGETOLOGIST',
      managerUserId: lead.user.id,
    });
    const foreign = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: 'TARGETOLOGIST',
    });
    await lead.api.get(`/projects/${project.id}`).expect(404);
    await lead.api.get(`/projects/${project.id}/assignments`).expect(404);
    const handed = dataOf<ProjectView>(
      await ops
        .post(`/projects/${project.id}/handover`, { version: project.version })
        .expect(200),
    );
    const brief = dataOf<ProjectView>(
      await lead.api.get(`/projects/${project.id}`).expect(200),
    );
    expect(brief.name).toBeTruthy();
    expect(brief).not.toHaveProperty('dealId');
    // По дате передачи интерфейс включает режим тимлида, команда — только своя (TEAM)
    expect(brief.handedOverAt).toBeTruthy();
    const teamOf = async () =>
      dataOf<{ items: { employeeId: string }[] }>(
        await lead.api.get(`/projects/${project.id}/assignments`).expect(200),
      ).items.map((row) => row.employeeId);
    expect(await teamOf()).toEqual([]);
    expect(brief.latestPeriod.items[0]).not.toHaveProperty('unitPrice');
    await lead.api
      .post(`/projects/${project.id}/assignments`, {
        version: handed.version,
        employeeId: own.employee.id,
        projectRoleId: own.projectRole.id,
      })
      .expect(403);
    await lead.api
      .post(`/projects/${project.id}/target-assignments`, {
        version: handed.version,
        employeeId: foreign.employee.id,
        projectRoleId: foreign.projectRole.id,
      })
      .expect(403);
    await lead.api
      .post(`/projects/${project.id}/target-assignments`, {
        version: handed.version,
        employeeId: own.employee.id,
        projectRoleId: own.projectRole.id,
      })
      .expect(201);
    const full = dataOf<ProjectView>(
      await lead.api.get(`/projects/${project.id}`).expect(200),
    );
    expect(full.dealId).toBeTruthy();
    expect(full.responsibleUserId).toBe(lead.user.id);
    expect(await teamOf()).toEqual([own.employee.id]);
    expect(
      await t.prisma.projectAssignment.count({
        where: { projectId: project.id },
      }),
    ).toBe(2);
  });
});
