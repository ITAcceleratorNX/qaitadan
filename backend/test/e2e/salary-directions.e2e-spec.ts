import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { secondProduction } from '../support/payroll-statements';
import { projectActor } from '../support/projects';
import { createRole, loginWithRole } from '../support/role-settings';
import { Role } from '../support/roles';
import { salesActor } from '../support/sales';

interface View {
  readonly isRequired: boolean;
  readonly currentDirectionId: string | null;
  readonly directions: { readonly id: string }[];
  readonly versions: {
    readonly versionNo: number;
    readonly directionId: string;
    readonly effectiveMonth: string;
  }[];
}
const DECEMBER = '2026-12-01';
const JANUARY = '2027-01-01';

/** ТЗ 3.3 §2: общий оклад входит в ведомость одного направления. */
describe('Направление общего оклада (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let actorId: string;
  let second: string;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-10T05:00:00Z')),
    });
    const actor = await salesActor(t, [Role.OPERATIONS_DIRECTOR]);
    ops = actor.api;
    actorId = actor.user.id;
    second = (await secondProduction(t)).id;
  });
  afterAll(async () => {
    await t.close();
  });

  const person = async (shared = true, other = second) => {
    const { employee } = await projectActor(t, Role.PERFORMER);
    if (shared)
      await t.prisma.employeeDirection.create({
        data: { employeeId: employee.id, directionId: other },
      });
    return employee.id;
  };
  const path = (id: string) => `/employees/${id}/salary-directions`;
  const view = async (id: string, api = ops) =>
    dataOf<View>(await api.get(path(id)).expect(200));
  const choose = (id: string, fields: object = {}, api = ops) =>
    api.post(path(id), {
      expectedVersion: null,
      directionId: t.directions.QAITADAN,
      effectiveMonth: DECEMBER,
      reason: 'Основная работа здесь',
      ...fields,
    });

  it('одно направление — выбирать не нужно; несколько — до выбора не определено', async () => {
    expect(await view(await person(false))).toMatchObject({
      isRequired: false,
      currentDirectionId: t.directions.QAITADAN,
      versions: [],
    });
    const id = await person();
    expect(await view(id)).toMatchObject({
      isRequired: true,
      currentDirectionId: null,
    });
    expect((await choose(id)).status).toBe(201);
    const next = await choose(id, {
      expectedVersion: 1,
      directionId: second,
      effectiveMonth: JANUARY,
    });
    // Январская запись декабрь не меняет, прежняя остаётся в истории
    expect(dataOf<View>(next)).toMatchObject({
      currentDirectionId: t.directions.QAITADAN,
      versions: [
        { versionNo: 2, directionId: second },
        { versionNo: 1, effectiveMonth: DECEMBER },
      ],
    });
    const changes = await t.prisma.payrollChange.count({
      where: { source: 'SALARY_DIRECTION', employeeId: id },
    });
    // Две записи, и каждая касается обоих направлений
    expect(changes).toBe(4);
    const [entry] = await t.prisma.auditLog.findMany({
      where: { entityType: 'SalaryStatementDirection' },
    });
    expect(entry).toMatchObject({ action: 'CREATE', actorUserId: actorId });
  });

  it('AdWave обычный оклад не платит: рядом с ним выбирать не нужно и нельзя', async () => {
    const id = await person(true, t.directions.ADWAVE);
    expect(await view(id)).toMatchObject({
      isRequired: false,
      currentDirectionId: t.directions.QAITADAN,
      directions: [{ id: t.directions.QAITADAN }],
    });
    const refused = await choose(id, { directionId: t.directions.ADWAVE });
    expect(errorOf(refused).code).toBe('SALARY_DIRECTION_INVALID');
  });

  it('чужое направление, устаревшая запись и пустая причина отклонены', async () => {
    const single = await person(false);
    const foreign = await choose(single, { directionId: second });
    expect(foreign.status).toBe(422);
    expect(errorOf(foreign).code).toBe('SALARY_DIRECTION_INVALID');
    const id = await person();
    await choose(id);
    const stale = await choose(id);
    expect(stale.status).toBe(409);
    expect(errorOf(stale).code).toBe('CONCURRENT_MODIFICATION');
    expect((await choose(id, { reason: ' ' })).status).toBe(400);
  });

  it('две одновременные записи: сохраняется одна', async () => {
    const id = await person();
    const statuses = (await Promise.all([choose(id), choose(id)])).map(
      ({ status }) => status,
    );
    expect(statuses.sort()).toEqual([201, 409]);
    expect((await view(id)).versions).toHaveLength(1);
  });

  it('месяц, где оклад уже в утверждённой ведомости, не меняется; следующий — меняется', async () => {
    const id = await person();
    await choose(id);
    const directionId = t.directions.QAITADAN;
    const run = await t.prisma.payrollRun.create({
      data: {
        directionId,
        month: new Date(DECEMBER),
        versionNo: 1,
        trigger: 'MANUAL',
        formulaVersion: 'test',
        resultHash: 'hash',
        recipientCount: 1,
        issueCount: 0,
        awaitingCount: 0,
        actorId,
      },
    });
    const statement = await t.prisma.payrollStatement.create({
      data: { directionId, month: new Date(DECEMBER) },
    });
    await t.prisma.payrollStatementVersion.create({
      data: {
        statementId: statement.id,
        revision: 1,
        runId: run.id,
        contentHash: 'hash',
        totals: {},
        createdById: actorId,
        lines: {
          create: {
            lineKey: `salary:${id}:2026-12`,
            section: 'CURRENT',
            kind: 'SALARY',
            state: 'CALCULATED',
            employeeId: id,
            isPartner: false,
            workMonth: new Date(DECEMBER),
            amount: '100000',
            details: {},
            lineHash: 'hash',
          },
        },
      },
    });
    for (const data of [
      { status: 'ON_REVIEW' as const },
      {
        status: 'APPROVED' as const,
        approvedById: actorId,
        approvedAt: new Date(),
      },
    ])
      await t.prisma.payrollStatement.update({
        where: { id: statement.id },
        data,
      });
    const toSecond = { expectedVersion: 1, directionId: second };
    const locked = await choose(id, toSecond);
    expect(locked.status).toBe(409);
    expect(errorOf(locked)).toMatchObject({
      code: 'SALARY_DIRECTION_MONTH_LOCKED',
      details: { months: [DECEMBER] },
    });
    // То же направление за тот же месяц ничего не меняет, поэтому запись разрешена
    expect((await choose(id, { expectedVersion: 1 })).status).toBe(201);
    expect(
      (
        await choose(id, {
          ...toSecond,
          expectedVersion: 2,
          effectiveMonth: JANUARY,
        })
      ).status,
    ).toBe(201);
  });

  it('читает право на условия оплаты, меняет — право на их изменение; РОП чужого не видит', async () => {
    const id = await person();
    const financier = (await salesActor(t, [Role.FINANCIER])).api;
    // Условия оплаты финансист по умолчанию не видит (матрица §6.2 плана)
    expect((await financier.get(path(id))).status).toBe(403);
    expect((await choose(id, {}, financier)).status).toBe(403);
    const head = (await salesActor(t, [Role.SALES_HEAD])).api;
    expect((await head.get(path(id))).status).toBe(404);
    const ceo = (await salesActor(t, [Role.CEO])).api;
    const role = await createRole(ceo, {
      grants: [{ resource: 'compensation', level: 'WRITE', scope: 'ALL' }],
    });
    const custom = (await loginWithRole(t, role.id)).api;
    expect((await choose(id, {}, custom)).status).toBe(201);
  });
});
