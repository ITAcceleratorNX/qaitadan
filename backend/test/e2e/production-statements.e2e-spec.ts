import { randomUUID } from 'node:crypto';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import {
  type PageView,
  STATEMENTS,
  type StatementRecipientView,
  type StatementStand,
  type StatementView,
  secondProduction,
  statementStand,
} from '../support/payroll-statements';
import { DECEMBER } from '../support/production-payroll';
import { createRole, loginWithRole } from '../support/role-settings';
import { Role } from '../support/roles';
import { salesActor } from '../support/sales';

const JANUARY = '2027-01-01';
type Actor = Awaited<ReturnType<StatementStand['person']>>;

/** ТЗ 3.3 §2–3 и §6: формирование, версии, итоги и чтение ведомости Production. */
describe('Ведомость Production: формирование и версии (e2e)', () => {
  let t: TestApp;
  let s: StatementStand;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-10T05:00:00Z')),
    });
    s = await statementStand(t);
  });
  afterAll(async () => {
    await t.close();
  });

  /** Исполнитель с приёмкой `accepted` роликов по 5 000 ₸. */
  const performer = async (accepted: string) => {
    const project = await s.project();
    const worker = await s.person();
    await s.term(worker, {
      scheme: 'PER_UNIT',
      unitRate: '5000.00',
      workUnitId: s.unit.id,
    });
    await s.join(project, worker, '12');
    await s.accept(project, worker, accepted);
    return { project, worker };
  };
  const recipient = async (id: string, { employee }: Actor, query = {}) =>
    (
      await s.read<PageView<StatementRecipientView>>(id, '/recipients', {
        employeeId: employee.id,
        ...query,
      })
    ).items[0];
  const roleApi = async (...grants: object[]) => {
    const ceo = (await salesActor(t, [Role.CEO])).api;
    return (await loginWithRole(t, (await createRole(ceo, { grants })).id)).api;
  };

  it('без расчёта ведомости нет: сервер предлагает сначала рассчитать', async () => {
    expect(await s.month(JANUARY)).toMatchObject({
      run: null,
      canForm: false,
      periodStatus: 'OPEN',
      statement: null,
    });
    const response = await s.request({ month: JANUARY });
    expect(response.status).toBe(409);
    expect(errorOf(response).code).toBe('PAYROLL_STATEMENT_NO_RUN');
    expect(await t.prisma.payrollStatement.count()).toBe(0);
  });

  it('одна строка на получателя; повтор не создаёт версию, изменение — создаёт с разницей', async () => {
    const { project, worker } = await performer('2');
    const run = await s.calculate();
    expect((await s.month()).canForm).toBe(true);
    const idempotencyKey = randomUUID();
    const body = { idempotencyKey, runId: run.id, expectedRevision: null };
    const first = await s.form(body);
    expect(first).toMatchObject({
      status: 'DRAFT',
      revision: 1,
      run: { id: run.id, versionNo: run.versionNo },
      isCurrent: true,
      update: null,
      blockers: [],
      mismatches: [],
      isMonthOver: false,
      // Финансист готовит, но не утверждает и не выгружает (права по умолчанию)
      allowedActions: ['REFRESH', 'SUBMIT'],
    });
    expect(await recipient(first.id, worker)).toMatchObject({
      recipientType: 'EMPLOYEE',
      pieces: '10000.00',
      accrued: '10000.00',
      payable: '10000.00',
      future: '0.00',
    });
    const owner = await recipient(first.id, project.owner);
    expect(owner).toMatchObject({ salary: '100000.00', payable: '100000.00' });

    // Тот же ключ и новый запрос с тем же содержанием возвращают ту же версию
    expect((await s.form(body)).revision).toBe(1);
    expect((await s.form()).revision).toBe(1);
    const reused = await s.request({ ...body, runId: randomUUID() });
    expect(reused.status).toBe(409);
    expect(errorOf(reused).code).toBe('IDEMPOTENCY_KEY_REUSED');

    await s.accept(project, worker, '1');
    const next = await s.calculate();
    const outdated = await s.read<StatementView>(first.id);
    expect(outdated).toMatchObject({
      revision: 1,
      isCurrent: false,
      blockers: ['OUTDATED'],
      update: { runId: next.id, changedCount: 1, difference: '5000.00' },
      allowedActions: ['REFRESH'],
    });
    type Changes = PageView<{
      difference: string;
      before: null;
      after: object;
    }>;
    const preview = await s.read<Changes>(first.id, '/changes', {
      against: 'RUN',
    });
    expect(preview.items).toMatchObject([
      { difference: '5000.00', before: null, after: { amount: '5000.00' } },
    ]);

    const second = await s.form();
    expect(second).toMatchObject({
      id: first.id,
      revision: 2,
      isCurrent: true,
    });
    expect(
      await s.read<Changes>(first.id, '/changes', { against: 'PREVIOUS' }),
    ).toEqual(preview);
    // Прежняя версия читается со своими суммами
    expect(await recipient(first.id, worker, { revision: '1' })).toMatchObject({
      payable: '10000.00',
    });
    expect(await recipient(first.id, worker)).toMatchObject({
      payable: '15000.00',
    });
    const versions = await s.read<PageView<{ revision: number }>>(
      first.id,
      '/versions',
    );
    expect(versions.items.map(({ revision }) => revision)).toEqual([2, 1]);
    const events = await s.read<PageView<object>>(first.id, '/events');
    expect(events.items).toMatchObject([
      { action: 'REFRESHED', revision: 2, fromStatus: 'DRAFT' },
      { action: 'FORMED', revision: 1, fromStatus: null, toStatus: 'DRAFT' },
    ]);
    expect(
      await t.prisma.auditLog.count({
        where: { entityType: 'PayrollStatement', entityId: first.id },
      }),
    ).toBe(2);
  });

  it('устаревший расчёт и чужая версия ведомости отклонены, параллельно создаётся одна версия', async () => {
    const { project, worker } = await performer('1');
    const old = await s.calculate();
    await s.form();
    await s.accept(project, worker, '1');
    const run = await s.calculate();
    const stale = await s.request({ runId: old.id });
    expect(stale.status).toBe(409);
    expect(errorOf(stale)).toMatchObject({
      code: 'PAYROLL_RUN_OUTDATED',
      details: { currentVersion: run.versionNo },
    });
    const wrong = await s.request({ expectedRevision: null });
    expect(wrong.status).toBe(409);
    expect(errorOf(wrong).code).toBe('CONCURRENT_MODIFICATION');

    const { statement } = await s.month();
    const responses = await Promise.all([s.request(), s.request()]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await s.month()).statement?.revision).toBe(
      (statement?.revision ?? 0) + 1,
    );
  });

  it('фильтр по проекту не добавляет общий оклад и не меняет итоги всей ведомости', async () => {
    const { project, worker } = await performer('2');
    const { id, totals } = await s.compose();
    const own = { projectId: project.id };
    const rows = await s.read<PageView<StatementRecipientView>>(
      id,
      '/recipients',
      own,
    );
    // У ответственного по проекту — строка «Не применяется», его оклад общий
    expect(
      Object.fromEntries(
        rows.items.map((row) => [row.employeeId, [row.salary, row.payable]]),
      ),
    ).toEqual({
      [worker.employee.id]: ['0.00', '10000.00'],
      [project.owner.employee.id]: ['0.00', '0.00'],
    });
    const selection = await s.read<StatementView['totals']>(id, '/totals', own);
    expect(selection.employees).toMatchObject({
      recipientCount: 2,
      payable: '10000.00',
    });
    expect((await s.read<StatementView>(id)).totals).toEqual(totals);
    const whole = await s.read<StatementView['totals']>(id, '/totals');
    expect(whole.employees.payable).toBe(totals.employees.payable);
    expect(whole.employees.recipientCount).toBe(
      totals.employees.recipientCount,
    );
    const options = await s.read<{ projects: { id: string }[] }>(
      id,
      '/options',
    );
    expect(options.projects.map((row) => row.id)).toContain(project.id);
  });

  it('партнёр считается отдельно от итога сотрудников', async () => {
    const before = (await s.compose()).totals;
    const { project, worker } = await performer('9');
    await t.prisma.employee.update({
      where: { id: worker.employee.id },
      data: { category: 'FREELANCER', userId: null },
    });
    const { id, totals } = await s.compose();
    expect(totals.partners).toMatchObject({
      recipientCount: before.partners.recipientCount + 1,
      payable: '45000.00',
    });
    // Прибавился только оклад ответственного за новый проект
    expect(
      Number(totals.employees.payable) - Number(before.employees.payable),
    ).toBe(100000);
    const partners = await s.read<PageView<StatementRecipientView>>(
      id,
      '/recipients',
      { recipientType: 'PARTNER' },
    );
    expect(partners.items).toMatchObject([{ employeeId: worker.employee.id }]);
    expect(project.id).toBeTruthy();
  });

  it('оклад сотрудника двух направлений: до выбора мешает утвердить, потом учтён в одной ведомости', async () => {
    const { project } = await performer('1');
    const { employee } = project.owner;
    const production = await secondProduction(t);
    await t.prisma.employeeDirection.create({
      data: { employeeId: employee.id, directionId: production.id },
    });
    const undecided = await s.compose();
    expect(undecided).toMatchObject({
      blockers: ['SALARY_DIRECTION_NOT_SET'],
      totals: { undecidedCount: 1, issueCount: 1 },
      allowedActions: ['REFRESH'],
    });
    const issues = await s.lines(undecided.id, { issues: 'true' });
    expect(issues).toMatchObject([
      { section: 'UNDECIDED', kind: 'SALARY', recipient: { id: employee.id } },
    ]);
    const choose = (expectedVersion: number | null, directionId: string) =>
      s.ops
        .post(`/employees/${employee.id}/salary-directions`, {
          expectedVersion,
          directionId,
          effectiveMonth: DECEMBER,
          reason: 'Основная работа',
        })
        .expect(201);
    await choose(null, production.id);
    // Направление оклада — часть содержания: версия устарела без нового расчёта
    expect((await s.read<StatementView>(undecided.id)).isCurrent).toBe(false);
    const elsewhere = await s.form();
    expect(elsewhere).toMatchObject({
      blockers: [],
      totals: { undecidedCount: 0 },
    });
    expect(await recipient(elsewhere.id, project.owner)).toMatchObject({
      salary: '0.00',
      payable: '0.00',
      separateCount: 1,
    });
    expect(await s.lines(elsewhere.id, { section: 'SEPARATE' })).toMatchObject([
      { salaryDirection: { id: production.id } },
    ]);
    await choose(1, s.directionId);
    expect(await recipient((await s.form()).id, project.owner)).toMatchObject({
      payable: '100000.00',
      separateCount: 0,
    });
  });

  it('неизвестная ставка видна и мешает отправить даже с фильтром по другому сотруднику', async () => {
    const [project, worker] = [await s.project(), await s.person()];
    await s.join(project, worker);
    const { id, blockers, totals, allowedActions } = await s.compose();
    expect(blockers).toEqual(['HAS_GAPS']);
    expect(totals.issueCount).toBe(1);
    expect(allowedActions).toEqual(['REFRESH']);
    const other = await s.read<PageView<StatementRecipientView>>(
      id,
      '/recipients',
      { employeeId: project.owner.employee.id, issues: 'true' },
    );
    expect(other.items).toEqual([]);
    expect((await s.read<StatementView>(id)).blockers).toEqual(['HAS_GAPS']);
    await s.term(worker, {
      scheme: 'PER_PROJECT',
      perProjectAmount: '1000.00',
    });
    expect((await s.compose()).blockers).toEqual([]);
  });

  it('права: суммы без оснований, чужая ведомость — 404, формирование — отдельно', async () => {
    const { worker, project } = await performer('1');
    const { id } = await s.compose();
    const grant = (level: string) => ({
      resource: 'accruals',
      level,
      scope: 'ALL',
    });
    const reader = await roleApi(grant('READ'));
    const seen = dataOf<StatementView>(
      await reader.get(`${STATEMENTS}/${id}`).expect(200),
    );
    expect(seen.allowedActions).toEqual([]);
    await reader.get(`${STATEMENTS}/${id}/recipients`).expect(200);
    await reader.get(`${STATEMENTS}/${id}/lines`).expect(403);
    await reader.get(`${STATEMENTS}/${id}/changes?against=RUN`).expect(403);
    expect((await s.request({}, reader)).status).toBe(403);
    const analyst = await roleApi(grant('BASIS'));
    await analyst.get(`${STATEMENTS}/${id}/lines`).expect(200);

    const paths = [
      '',
      '/versions',
      '/events',
      '/recipients',
      '/totals',
      '/options',
    ];
    const closed = async (api: ApiClient, status: number) => {
      for (const path of paths)
        await api.get(`${STATEMENTS}/${id}${path}`).expect(status);
    };
    // Исполнителю виден только свой заработок в профиле
    await closed(worker.api, 404);
    await closed(project.owner.api, 403);
    await s.financier.api.get(`${STATEMENTS}/${randomUUID()}`).expect(404);
    await s.financier.api
      .get(`${STATEMENTS}/${id}/recipients?revision=99`)
      .expect(404);
  });
});
