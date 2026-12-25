import { randomUUID } from 'node:crypto';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';

interface PercentView {
  id: string;
  projectPeriodId: string;
  versionNo: number;
  source: string | null;
  percent: string | null;
  reason: string;
}

/** Процент для оплаты по назначению (ТЗ Production 3.1 §4, ADR-35 п. 5). */
describe('Процент для оплаты (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  beforeAll(async () => {
    t = await createTestApp();
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });

  /** Участник проекта с 1 декабря; у AdWave ответственного и роли назначают иначе. */
  const fixture = async ({ adwave = false } = {}) => {
    const directionId = adwave ? t.directions.ADWAVE : t.directions.QAITADAN;
    const owner = adwave
      ? null
      : await projectActor(t, Role.OPERATIONS_MARKETER, { directionId });
    const worker = await projectActor(t, Role.PERFORMER, {
      directionId,
      ...(adwave && { projectRoleCode: 'TARGETOLOGIST' }),
    });
    const { project } = await signedProject(t, ops, accountant, {
      directionId,
      ...(owner && { responsibleUserId: owner.user.id }),
    });
    if (owner) await assignProject(ops, project.id, owner);
    const assignment = await assignProject(ops, project.id, worker);
    const periodId = project.latestPeriod.id;
    const version = async () =>
      (
        await t.prisma.projectAssignment.findUniqueOrThrow({
          where: { id: assignment.id },
        })
      ).version;
    const body = async (fields: object = {}) => ({
      version: await version(),
      projectPeriodId: periodId,
      source: 'MANUAL',
      percent: '60',
      reason: 'Согласовано',
      idempotencyKey: randomUUID(),
      ...fields,
    });
    const put = async (fields: object = {}, api = ops) =>
      api.put(
        `/project-assignments/${assignment.id}/pay-percent`,
        await body(fields),
      );
    const history = async (api = ops) =>
      dataOf<{ items: PercentView[] }>(
        await api
          .get(`/project-assignments/${assignment.id}/pay-percents`)
          .expect(200),
      ).items;
    return { owner, worker, project, assignment, periodId, body, put, history };
  };

  it('решение за период — новая версия с причиной, прежние остаются', async () => {
    const f = await fixture();
    expect(await f.history()).toEqual([]);
    const first = dataOf<PercentView>(await f.put());
    expect(first).toMatchObject({
      projectPeriodId: f.periodId,
      versionNo: 1,
      source: 'MANUAL',
      percent: '60',
      reason: 'Согласовано',
    });
    await f.put({ percent: '125.5', reason: 'Перевыполнение' });
    await f.put({ source: null, percent: null, reason: 'По условиям' });
    expect(
      (await f.history()).map(({ versionNo, source, percent }) => [
        versionNo,
        source,
        percent,
      ]),
    ).toEqual([
      [3, null, null],
      [2, 'MANUAL', '125.5'],
      [1, 'MANUAL', '60'],
    ]);
  });

  it('повтор запроса не создаёт ещё одну версию, другое тело с тем же ключом — конфликт', async () => {
    const f = await fixture();
    const body = await f.body();
    const path = `/project-assignments/${f.assignment.id}/pay-percent`;
    const [first, second] = [
      dataOf<PercentView>(await ops.put(path, body).expect(200)),
      dataOf<PercentView>(await ops.put(path, body).expect(200)),
    ];
    expect(second).toEqual(first);
    expect(await f.history()).toHaveLength(1);
    expect(
      errorOf(await ops.put(path, { ...body, percent: '70' }).expect(409)).code,
    ).toBe('IDEMPOTENCY_KEY_REUSED');
    // Тот же номер версии назначения с новым ключом — чужая правка, а не повтор
    expect(
      errorOf(
        await ops
          .put(path, { ...body, idempotencyKey: randomUUID() })
          .expect(409),
      ).code,
    ).toBe('CONCURRENT_MODIFICATION');
  });

  it('ноль сохраняется как значение, пустое ручное и лишнее значение отклоняются', async () => {
    const f = await fixture();
    expect(dataOf<PercentView>(await f.put({ percent: '0' })).percent).toBe(
      '0',
    );
    for (const fields of [
      { percent: null },
      { source: 'PLAN_COMPLETION', percent: '60' },
      { source: null, percent: '60' },
    ]) {
      const response = await f.put(fields);
      expect(response.status).toBe(422);
      expect(errorOf(response).code).toBe('ASSIGNMENT_PAY_PERCENT_INVALID');
    }
    for (const percent of ['-5', '1000', '10.12345', 60])
      expect((await f.put({ percent })).status).toBe(400);
    expect((await f.put({ reason: '  ' })).status).toBe(400);
  });

  it('период чужого проекта и период без участия не подходят', async () => {
    const f = await fixture();
    const other = await fixture();
    for (const projectPeriodId of [other.periodId, randomUUID()])
      expect(errorOf(await f.put({ projectPeriodId })).code).toBe(
        'ASSIGNMENT_PAY_PERCENT_PERIOD_INVALID',
      );
    expect(await f.history()).toEqual([]);
  });

  it('право вести проект не даёт ни видеть, ни менять процент', async () => {
    const f = await fixture();
    const path = `/project-assignments/${f.assignment.id}`;
    if (!f.owner) throw new Error('Project has no owner');
    for (const { api } of [f.owner, f.worker]) {
      await api.get(`${path}/pay-percents`).expect(403);
      await api.put(`${path}/pay-percent`, await f.body()).expect(403);
    }
    expect(
      (await ops.get(`/project-assignments/${randomUUID()}/pay-percents`))
        .status,
    ).toBe(404);
  });

  it('в AdWave процент назначения не используется, начислений запрос не создаёт', async () => {
    const f = await fixture({ adwave: true });
    expect(errorOf(await f.put()).code).toBe('ASSIGNMENT_PAY_PERCENT_NOT_USED');
    const production = await fixture();
    expect((await production.put()).status).toBe(200);
    expect(await t.prisma.accrual.count()).toBe(0);
    expect(await t.prisma.adwavePayrollRun.count()).toBe(0);
  });

  it('две одновременные правки: проходит одна', async () => {
    const f = await fixture();
    const bodies = [await f.body(), await f.body({ percent: '70' })];
    const path = `/project-assignments/${f.assignment.id}/pay-percent`;
    const statuses = (
      await Promise.all(bodies.map((body) => ops.put(path, body)))
    ).map(({ status }) => status);
    expect(statuses.sort()).toEqual([200, 409]);
    expect(await f.history()).toHaveLength(1);
  });
});
