import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import { approveVersion, signApproved } from '../support/contracts';
import {
  type ProjectView,
  type AssignmentView,
  projectActor,
  projectContract,
  signedProject,
  assignProject,
  allocate,
} from '../support/projects';
describe('Проекты: откат конвертации и совмещение ролей', () => {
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
  it('ошибка второго кандидата откатывает утверждение состава, первое назначение и весь аудит', async () => {
    const fixture = await projectContract(t, ops);
    const members = [
      await projectActor(t, Role.PERFORMER),
      await projectActor(t, Role.PERFORMER),
    ];
    const preliminary: AssignmentView[] = [];
    for (const member of members) {
      const deal = await t.prisma.deal.findUniqueOrThrow({
        where: { id: fixture.deal.id },
      });
      preliminary.push(
        dataOf<AssignmentView>(
          await ops
            .post(`/deals/${deal.id}/assignments`, {
              version: deal.version,
              employeeId: member.employee.id,
              projectRoleId: member.projectRole.id,
            })
            .expect(201),
        ),
      );
    }
    const second = [...preliminary].sort((a, b) => a.id.localeCompare(b.id))[1];
    if (!second) throw new Error('No second assignment');
    await t.prisma.employee.update({
      where: { id: second.employeeId },
      data: { isActive: false },
    });
    await approveVersion(ops, fixture.version);
    const signed = await signApproved(accountant, fixture.contract.id);
    const projectId = signed.projectLaunch?.projectId;
    if (!projectId) throw new Error('No project');
    const before = await t.prisma.project.findUniqueOrThrow({
      where: { id: projectId },
    });
    const audit = await t.prisma.auditLog.count();
    await ops
      .post(`/projects/${projectId}/team/confirm`, {
        version: before.version,
        accept: preliminary.map((a) => a.id),
      })
      .expect(422);
    expect(
      await t.prisma.projectAssignment.count({
        where: { sourceAssignmentId: { in: preliminary.map((a) => a.id) } },
      }),
    ).toBe(0);
    expect(
      (
        await t.prisma.projectAssignment.findMany({
          where: { dealId: fixture.deal.id },
        })
      ).every((a) => a.endReason === null),
    ).toBe(true);
    expect(
      await t.prisma.project.findUniqueOrThrow({ where: { id: projectId } }),
    ).toEqual(before);
    expect(await t.prisma.auditLog.count()).toBe(audit);
  });
  it('финансист + исполнитель не переносит поля и область одной роли в другую', async () => {
    const own = await signedProject(t, ops, accountant);
    const foreign = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    const actor = await projectActor(t, Role.PERFORMER, {
      roles: [Role.FINANCIER, Role.PERFORMER],
    });
    const assignment = await assignProject(ops, own.project.id, actor);
    const item = own.project.latestPeriod.items[0];
    if (!item) throw new Error('No scope item');
    await allocate(ops, own.project.id, item.id, assignment.id, '2').then(
      (r) => {
        expect(r.status).toBe(200);
      },
    );
    await t.prisma.projectAssignment.create({
      data: {
        projectId: foreign.project.id,
        employeeId: actor.employee.id,
        projectRoleId: actor.projectRole.id,
        stage: 'CONFIRMED',
        validFrom: new Date('2026-12-01'),
      },
    });
    const full = dataOf<ProjectView>(
      await actor.api.get(`/projects/${own.project.id}`).expect(200),
    );
    expect(full.name).toBeTruthy();
    expect(full.latestPeriod.items[0]).not.toHaveProperty('unitPrice');
    expect(
      dataOf<object>(
        await actor.api.get(`/projects/${foreign.project.id}`).expect(200),
      ),
    ).toEqual({
      id: foreign.project.id,
      contractId: foreign.project.contractId,
    });
    await actor.api.get(`/projects/${foreign.project.id}/periods`).expect(404);
    await actor.api
      .get(`/projects/${foreign.project.id}/assignments`)
      .expect(404);
    const hidden = dataOf<{ items: object[] }>(
      await actor.api
        .get(`/projects?q=${encodeURIComponent(foreign.project.name)}`)
        .expect(200),
    );
    expect(hidden.items).toEqual([]);
  });
});
