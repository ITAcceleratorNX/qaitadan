import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  approveVersion,
  launchedProjectId,
  signApproved,
} from '../support/contracts';
import {
  type ProjectView,
  type AssignmentView,
  type PeriodView,
  projectActor,
  projectContract,
  signedProject,
  assignProject,
  allocate,
  holdProlongationCall,
} from '../support/projects';
describe('Проекты: создание, периоды, назначения и пролонгация', () => {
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
  it('подписание запускает проект один раз, наследует направление и оставляет подбор кандидатами', async () => {
    const fixture = await projectContract(t, ops);
    await ops.post(`/deals/${fixture.deal.id}/project`, {}).expect(422);
    const member = await projectActor(t, Role.OPERATIONS_MARKETER);
    const deal = await t.prisma.deal.findUniqueOrThrow({
      where: { id: fixture.deal.id },
    });
    const preliminary = dataOf<AssignmentView>(
      await ops
        .post(`/deals/${deal.id}/assignments`, {
          version: deal.version,
          employeeId: member.employee.id,
          projectRoleId: member.projectRole.id,
        })
        .expect(201),
    );
    await approveVersion(ops, fixture.version);
    const signed = await signApproved(accountant, fixture.contract.id);
    expect(signed.status).toBe('SIGNED');
    const projectId = await launchedProjectId(ops, fixture.contract.id);
    // Повтор вручную не создаёт второй проект
    expect(
      errorOf(await ops.post(`/deals/${deal.id}/project`, {}).expect(409)).code,
    ).toBe('PROJECT_ALREADY_EXISTS_FOR_DEAL');
    const project = dataOf<ProjectView>(
      await ops.get(`/projects/${projectId}`).expect(200),
    );
    expect(project).toMatchObject({
      directionId: t.directions.QAITADAN,
      status: 'TEAM_FORMING',
    });
    expect(project.latestPeriod).toMatchObject({
      startsOn: '2026-12-01',
      endsOn: '2026-12-31',
      prolongationDueOn: '2026-12-26',
    });
    expect(project.latestPeriod.items.map((i) => i.totalPrice).sort()).toEqual([
      '100.25',
      '50.00',
    ]);
    // Кандидат не становится участником без утверждения состава (ADR-27, D3)
    expect(
      await t.prisma.projectAssignment.findUniqueOrThrow({
        where: { id: preliminary.id },
      }),
    ).toMatchObject({ stage: 'PRELIMINARY', endReason: null });
    await member.api.get(`/projects/${projectId}`).expect(404);
    await ops
      .post(`/projects/${projectId}/team/confirm`, {
        version: project.version,
        accept: [preliminary.id],
      })
      .expect(200);
    expect(
      await t.prisma.projectAssignment.findUniqueOrThrow({
        where: { id: preliminary.id },
      }),
    ).toMatchObject({ stage: 'PRELIMINARY', endReason: 'CONVERTED' });
    expect(
      await t.prisma.projectAssignment.findUniqueOrThrow({
        where: { sourceAssignmentId: preliminary.id },
      }),
    ).toMatchObject({
      projectId,
      employeeId: member.employee.id,
      stage: 'CONFIRMED',
    });
    await member.api.get(`/projects/${projectId}`).expect(200);
    expect(await t.prisma.project.count({ where: { dealId: deal.id } })).toBe(
      1,
    );
    const ceo = await salesActor(t, [Role.CEO]);
    await ceo.api.post(`/deals/${deal.id}/project`, {}).expect(403);
  });
  it('ответственный правит даты, назначенный владелец направления продлевает с копией объёмов и распределения', async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
    });
    const assignment = await assignProject(ops, project.id, owner);
    const item = project.latestPeriod.items[0];
    if (!item) throw new Error('No scope item');
    await allocate(ops, project.id, item.id, assignment.id, '2').then((r) => {
      expect(r.status).toBe(200);
    });
    const changed = dataOf<PeriodView>(
      await owner.api
        .patch(`/project-periods/${project.latestPeriod.id}`, {
          version: 1,
          startsOn: '2026-12-02',
          endsOn: '2026-12-31',
        })
        .expect(200),
    );
    // Опер. директор ведёт периоды всех проектов, даже где он не ответственный
    const confirmed = dataOf<PeriodView>(
      await ops
        .patch(`/project-periods/${changed.id}`, {
          version: changed.version,
          startsOn: '2026-12-02',
          endsOn: '2026-12-31',
        })
        .expect(200),
    );
    await holdProlongationCall(owner.api, changed.id);
    const next = dataOf<{ period: PeriodView; nextPeriod: PeriodView }>(
      await owner.api
        .post(`/project-periods/${changed.id}/prolongation`, {
          version: confirmed.version,
          result: 'EXTENDED',
        })
        .expect(200),
    );
    expect(next.nextPeriod).toMatchObject({
      startsOn: '2027-01-01',
      endsOn: '2027-01-31',
    });
    const oldItems = await t.prisma.projectScopeItem.findMany({
      where: { projectPeriodId: changed.id },
      orderBy: { nameSnapshot: 'asc' },
    });
    const newItems = await t.prisma.projectScopeItem.findMany({
      where: { projectPeriodId: next.nextPeriod.id },
      orderBy: { nameSnapshot: 'asc' },
    });
    expect(
      newItems.map((i) => [
        i.nameSnapshot,
        i.unitPrice.toString(),
        i.plannedVolume?.toString(),
      ]),
    ).toEqual(
      oldItems.map((i) => [
        i.nameSnapshot,
        i.unitPrice.toString(),
        i.plannedVolume?.toString(),
      ]),
    );
    expect(
      await t.prisma.projectScopeItemAssignment.count({
        where: {
          scopeItem: { projectPeriodId: next.nextPeriod.id },
          assignmentId: assignment.id,
        },
      }),
    ).toBe(1);
    await owner.api
      .post(`/project-periods/${changed.id}/prolongation`, {
        version: next.period.version,
        result: 'EXTENDED',
      })
      .expect(422);
    // Следующий период ещё не начался: итог по нему не записывается
    const reason = await t.prisma.prolongationRefusalReason.findFirstOrThrow();
    const early = await owner.api
      .post(`/project-periods/${next.nextPeriod.id}/prolongation`, {
        version: 1,
        result: 'NOT_EXTENDED',
        refusalReasonId: reason.id,
        comment: 'Завершили сотрудничество',
      })
      .expect(422);
    expect(errorOf(early).code).toBe('PROJECT_PERIOD_NOT_STARTED');
  });
  it('гонка правок не теряет изменения; ошибка перекрывающегося периода откатывает решение и аудит', async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
    });
    await assignProject(ops, project.id, owner);
    const current = dataOf<ProjectView>(
      await ops.get(`/projects/${project.id}`).expect(200),
    );
    const results = await Promise.all(
      ['А', 'Б'].map((name) =>
        ops.patch(`/projects/${project.id}`, {
          version: current.version,
          name,
        }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    await holdProlongationCall(owner.api, project.latestPeriod.id);
    const audit = await t.prisma.auditLog.count();
    const failed = await owner.api
      .post(`/project-periods/${project.latestPeriod.id}/prolongation`, {
        version: 1,
        result: 'EXTENDED',
        startsOn: '2026-12-15',
        endsOn: '2027-01-15',
      })
      .expect(409);
    expect(errorOf(failed).code).toBe('PROJECT_PERIOD_OVERLAP');
    expect(await t.prisma.auditLog.count()).toBe(audit);
    expect(
      await t.prisma.projectPeriod.count({ where: { projectId: project.id } }),
    ).toBe(1);
    expect(
      (
        await t.prisma.projectPeriod.findUniqueOrThrow({
          where: { id: project.latestPeriod.id },
        })
      ).version,
    ).toBe(1);
  });
  it('запрет возврата сделки сохраняет предподбор и договор', async () => {
    const owner = await salesActor(t);
    const fixture = await projectContract(t, ops, { ownerId: owner.user.id });
    const member = await projectActor(t, Role.PERFORMER);
    const before = await t.prisma.deal.findUniqueOrThrow({
      where: { id: fixture.deal.id },
    });
    const assignment = dataOf<AssignmentView>(
      await ops
        .post(`/deals/${before.id}/assignments`, {
          version: before.version,
          employeeId: member.employee.id,
          projectRoleId: member.projectRole.id,
        })
        .expect(201),
    );
    const current = await t.prisma.deal.update({
      where: { id: before.id },
      data: { stage: 'FINAL_PROPOSAL' },
    });
    await owner.api
      .post(`/deals/${before.id}/return`, {
        version: current.version,
        comment: 'Нельзя вернуть с 1.7',
      })
      .expect(422);
    expect(
      (
        await t.prisma.projectAssignment.findUniqueOrThrow({
          where: { id: assignment.id },
        })
      ).endReason,
    ).toBeNull();
    const ready = await t.prisma.deal.update({
      where: { id: before.id },
      data: { stage: 'CONTRACT_APPROVAL' },
    });
    await owner.api
      .post(`/deals/${before.id}/return`, {
        version: ready.version,
        comment: 'Пересогласовать',
      })
      .expect(422);
    expect(
      (
        await t.prisma.projectAssignment.findUniqueOrThrow({
          where: { id: assignment.id },
        })
      ).endReason,
    ).toBeNull();
    expect(
      (
        await t.prisma.contract.findUniqueOrThrow({
          where: { id: fixture.contract.id },
        })
      ).status,
    ).toBe('DRAFT');
  });
});
