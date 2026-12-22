import { AdwavePayrollRefresher } from '../../src/modules/finance';
import { AdwavePayrollInputs } from '../../src/modules/finance/application/adwave-payroll-snapshot';
import { Clock } from '../../src/platform/time/clock';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import {
  createRole,
  grantDirectly,
  loginWithRole,
} from '../support/role-settings';
import {
  projectActor,
  signedProject,
  type ProjectView,
} from '../support/projects';
import { calculationSetup } from '../support/calculations';
import { salesActor } from '../support/sales';
import {
  DEC,
  EIGHT,
  NOV,
  adwaveNovember,
  type Actor,
} from '../support/adwave-statements';

/** Часы теста: дату двигают вперёд, чтобы проверить наступление старта проекта. */
class StepClock extends Clock {
  at = new Date('2026-12-02T08:00:00Z');
  now() {
    return new Date(this.at.getTime());
  }
}

interface Refresh {
  state: string;
  runVersion: number | null;
  requestedRevision: number;
  processedRevision: number;
  errorCode: string | null;
  affectedEmployees: number | null;
  changes: { sourceType: string }[];
}
interface Economics {
  checkKzt: string | null;
  plan: { fotTotal: string; margin: string } | null;
  actual: {
    status: string;
    reasons: string[];
    fotApproved: string;
    fotPreliminary: string;
    fotTotal: string | null;
    fotKnown: string;
    taxAmount: string | null;
    margin: string | null;
  };
  deviation: { fotTotal: string | null; margin: string | null } | null;
  adwave: {
    freshness: string;
    problems: { code: string; employeeId?: string }[];
  };
  fot?: unknown;
}
interface Breakdown {
  total: string;
  totalDelta: string;
  items: {
    kind: string;
    change: string;
    employeeId: string;
    month: string;
    amount: string;
    before: string | null;
    delta: string | null;
    confirmed: boolean;
    carriedFrom: { statementId: string; month: string } | null;
  }[];
  meta: { total: number };
}
interface Discrepancies {
  protected: boolean;
  rows: {
    employeeId: string;
    delta: string;
    compensated: string;
    remaining: string;
    lines: { month: string; delta: string }[];
  }[];
}

/**
 * ТЗ 2.5–2.6: правка → задание → расчёт → ведомость и экономика без ручного запуска.
 * Таргетолог Middle DR.ZUB: 30 000 + 18 000 + 22 000 = 70 000 ₸, 21 из 22 дней — в ноябре;
 * 8 баллов вместо 15 дают половину бонуса: −11 000 ₸.
 */
describe('AdWave 2.5–2.6: автоматический перерасчёт и экономика проекта', () => {
  let t: TestApp;
  let s: Awaited<ReturnType<typeof adwaveNovember>>;
  let periodId: string;
  let statementId: string;
  let marginOnly: ApiClient;
  let ownRoleId: string;
  const clock = new StepClock();

  const drain = () => t.app.get(AdwavePayrollRefresher).drain();
  const refresh = async (month = NOV) =>
    dataOf<Refresh>(
      await s.financier
        .get(`/adwave-payroll/refresh?month=${month}`)
        .expect(200),
    );
  const economics = async (as = s.ceo) =>
    dataOf<Economics>(
      await as.get(`/finance/project-economics/${periodId}`).expect(200),
    );
  const breakdown = async (as = s.ceo, query = '') =>
    dataOf<Breakdown>(
      await as
        .get(
          `/finance/project-economics/${periodId}/breakdown?limit=50${query}`,
        )
        .expect(200),
    );
  const discrepancies = async (as = s.financier) =>
    dataOf<Discrepancies>(
      await as
        .get(`/adwave-payroll/statements/${statementId}/discrepancies`)
        .expect(200),
    );
  const quality = async (actor: Actor, scores?: typeof EIGHT) => {
    const row = await t.prisma.adwaveQualityEvaluation.findFirstOrThrow({
      where: { periodId, employeeId: actor.employee.id },
    });
    await s.evaluate(actor, row.version, scores).expect(200);
  };
  const runs = () =>
    t.prisma.adwavePayrollRun.count({
      where: { directionId: t.directions.ADWAVE, month: new Date(NOV) },
    });

  beforeAll(async () => {
    t = await createTestApp({ clock });
    s = await adwaveNovember(t);
    periodId = s.project.latestPeriod.id;
    // Доступ «свои основания»: роль по умолчанию исполнителю его не даёт
    const own = await createRole(s.ceo, {
      grants: [{ resource: 'accruals', level: 'BASIS', scope: 'SELF' }],
    });
    ownRoleId = own.id;
    for (const actor of [s.target, s.lead])
      await grantDirectly(t, actor.user.id, ownRoleId);
    marginOnly = (
      await loginWithRole(
        t,
        (
          await createRole(s.ceo, {
            grants: [
              { resource: 'projects', level: 'READ', scope: 'ALL' },
              { resource: 'project_finance', level: 'READ', scope: 'ALL' },
            ],
          })
        ).id,
      )
    ).api;
    statementId = dataOf<{ id: string }>(
      await s.financier
        .post('/adwave-payroll/statements', { month: NOV })
        .expect(201),
    ).id;
  });
  afterAll(async () => {
    await t.close();
  });

  it('без финансового профиля: ФОТ известен, зависимые показатели — с причиной', async () => {
    const view = await economics();
    expect(view.actual).toMatchObject({
      status: 'NOT_CALCULATED',
      reasons: expect.arrayContaining(['PARAMETERS_MISSING']) as unknown,
      margin: null,
    });
    // Декабрь не рассчитан, а тимлид в проекте остаётся: оклад за декабрь неизвестен
    expect(view.adwave.problems.map((p) => p.code)).toEqual([
      'MONTH_NOT_CALCULATED',
    ]);
    await s.recalc(DEC, 'dec-1');
    expect((await economics()).actual).toMatchObject({
      reasons: ['PARAMETERS_MISSING'],
      fotApproved: '0.00',
    });
  });

  it('сохранение тех же данных не запускает пересчёт', async () => {
    const before = [await runs(), (await refresh()).requestedRevision];
    await quality(s.target);
    await drain();
    expect([await runs(), (await refresh()).requestedRevision]).toEqual(before);
  });

  it('оценка: ведомость снята с проверки, расчёт и экономика обновились сами', async () => {
    await calculationSetup(t);
    await s.financier
      .post(`/adwave-payroll/statements/${statementId}/submit`, { revision: 1 })
      .expect(200);
    const was = await economics();
    const targetBefore = await part(s.target);
    await quality(s.target, EIGHT);

    expect(await refresh()).toMatchObject({
      state: 'UPDATING',
    });
    expect((await refresh()).changes[0]?.sourceType).toBe('QUALITY');
    expect((await economics()).adwave.freshness).toBe('UPDATING');
    expect(await s.statement(statementId)).toMatchObject({
      status: 'DRAFT',
      needsRecalculation: true,
    });
    // Утверждение из прежней вкладки
    await s.approver
      .post(`/adwave-payroll/statements/${statementId}/approve`, {
        revision: 1,
        idempotencyKey: 'old-tab',
      })
      .expect(409);

    await drain();
    expect(await refresh()).toMatchObject({
      state: 'CURRENT',
      affectedEmployees: 1,
    });
    expect(await s.statement(statementId)).toMatchObject({
      status: 'DRAFT',
      revision: 2,
      needsRecalculation: false,
    });
    const now = await economics();
    const diff = (a: string | null, b: string | null) =>
      (Number(a) - Number(b)).toFixed(2);
    expect(diff(now.actual.fotTotal, was.actual.fotTotal)).toBe('-11000.00');
    expect(diff(now.actual.margin, was.actual.margin)).toBe('11000.00');
    expect(now.plan).toEqual(was.plan);
    expect(now.checkKzt).toBe(was.checkKzt);
    expect(targetBefore).toBe('70000.00');
    expect(await part(s.target)).toBe('59000.00');

    const changes = dataOf<{
      reasons: { sourceType: string }[];
      rows: {
        employeeId: string;
        details: { kind: string; code: string | null; delta: string }[];
      }[];
    }>(
      await s.financier
        .get(`/adwave-payroll/statements/${statementId}/changes`)
        .expect(200),
    );
    expect(changes.reasons).toMatchObject([{ sourceType: 'QUALITY' }]);
    expect(changes.rows).toHaveLength(1);
    expect(changes.rows[0]?.details).toContainEqual(
      expect.objectContaining({ kind: 'COMPONENT', delta: '-11000' }),
    );
  });

  it('расшифровка: было, стало и разница; итог относится ко всей выборке', async () => {
    const own = await breakdown(
      s.ceo,
      `&employeeId=${s.target.employee.id}&kind=PART`,
    );
    expect(own.total).toBe('59000.00');
    expect(own.totalDelta).toBe('-11000.00');
    const [november] = own.items;
    expect(november).toMatchObject({
      month: NOV,
      change: 'CHANGED',
      before: '66818.18',
      confirmed: false,
    });
    const all = await breakdown();
    const page = dataOf<Breakdown>(
      await s.ceo
        .get(`/finance/project-economics/${periodId}/breakdown?limit=1`)
        .expect(200),
    );
    expect(page.items).toHaveLength(1);
    expect([page.total, page.meta.total]).toEqual([all.total, all.meta.total]);
    expect(all.total).toBe((await economics()).actual.fotTotal);
  });

  it('две правки подряд — один расчёт по последним данным', async () => {
    const before = await runs();
    await quality(s.target);
    await quality(s.target, { ...EIGHT, metrics: 3 });
    await drain();
    await drain();
    expect(await runs()).toBe(before + 1);
    // 10 баллов: 70 % от 22 000
    expect(await part(s.target)).toBe('63400.00');
  });

  it('сбой: прежний результат цел, причина видна, повтор восстанавливает', async () => {
    const before = [await runs(), await part(s.target)];
    const inputs = t.app.get(AdwavePayrollInputs);
    await quality(s.target);
    const spy = jest
      .spyOn(inputs, 'input')
      .mockRejectedValue(new Error('сбой чтения'));
    await drain();
    spy.mockRestore();
    expect([await runs(), await part(s.target)]).toEqual(before);
    expect(await refresh()).toMatchObject({
      state: 'FAILED',
      errorCode: 'ADWAVE_REFRESH_FAILED',
    });
    await marginOnly
      .post('/adwave-payroll/refresh/retry', { month: NOV })
      .expect(403);
    await s.financier
      .post('/adwave-payroll/refresh/retry', { month: NOV })
      .expect(200);
    expect((await refresh()).state).toBe('CURRENT');
    expect(await part(s.target)).toBe('70000.00');
  });

  it('права: маржа без имён и расшифровки; исполнитель — только свои строки', async () => {
    const margin = await economics(marginOnly);
    expect(margin.actual.margin).not.toBeNull();
    expect(margin.adwave.problems.every((p) => !p.employeeId)).toBe(true);
    await marginOnly
      .get(`/finance/project-economics/${periodId}/breakdown`)
      .expect(403);
    await s.target.api
      .get(`/finance/project-economics/${periodId}`)
      .expect(403);
    const own = await breakdown(s.target.api);
    expect(own.total).toBe('70000.00');
    expect(own.items.every((i) => i.employeeId === s.target.employee.id)).toBe(
      true,
    );
    const foreign = await breakdown(
      s.target.api,
      `&employeeId=${s.lead.employee.id}`,
    );
    expect([foreign.total, foreign.meta.total]).toEqual(['0.00', 0]);
    // Сотрудник без строк в периоде не узнаёт, что период существует
    const stranger = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: 'TARGETOLOGIST',
    });
    await grantDirectly(t, stranger.user.id, ownRoleId);
    await stranger.api
      .get(`/finance/project-economics/${periodId}/breakdown`)
      .expect(404);
  });

  it('закрытие: расход тот же, перенос не удваивает; поздняя правка — расхождение', async () => {
    const before = await economics();
    const { revision } = await s.statement(statementId);
    await s.financier
      .post(`/adwave-payroll/statements/${statementId}/submit`, { revision })
      .expect(200);
    for (const step of ['approve', 'close'])
      await s.decider
        .post(`/adwave-payroll/statements/${statementId}/${step}`, {
          revision,
          idempotencyKey: step,
        })
        .expect(200);
    await drain();
    const closed = await economics();
    expect(closed.actual.fotTotal).toBe(before.actual.fotTotal);
    const rows = (await breakdown(s.ceo, `&employeeId=${s.target.employee.id}`))
      .items;
    expect(rows.map((r) => [r.month, r.amount, r.confirmed])).toEqual([
      [NOV, '66818.18', true],
      [DEC, '3181.82', true],
    ]);
    expect(rows[1]?.carriedFrom).toEqual({ statementId, month: NOV });
    expect((await discrepancies()).rows).toEqual([]);

    const count = await runs();
    await quality(s.target, EIGHT);
    await drain();
    expect(await runs()).toBe(count);
    expect(await s.statement(statementId)).toMatchObject({
      status: 'CLOSED',
      revision,
    });
    expect((await economics()).actual.fotTotal).toBe(before.actual.fotTotal);
    const [row] = (await discrepancies()).rows;
    expect(row).toMatchObject({
      employeeId: s.target.employee.id,
      delta: '-11000',
      remaining: '-11000',
    });
    expect(row?.lines.map((l) => l.month)).toEqual([NOV, DEC]);
    // Чужое расхождение исполнитель не видит
    expect((await discrepancies(s.lead.api)).rows).toEqual([]);
  });

  it('поправка в открытом месяце: один раз в декабре и в экономике, разница закрыта', async () => {
    const before = await economics();
    await s.decider
      .post('/adwave-payroll/adjustments', {
        employeeId: s.target.employee.id,
        projectId: s.project.id,
        targetMonth: DEC,
        kind: 'ADJUSTMENT',
        amount: '-11000',
        reason: 'Оценка исправлена после закрытия',
        sourceStatementId: statementId,
      })
      .expect(201);
    await drain();
    await drain();
    const after = await economics();
    expect(
      Number(after.actual.fotTotal) - Number(before.actual.fotTotal),
    ).toBeCloseTo(-11000, 2);
    expect((await discrepancies()).rows).toMatchObject([
      { delta: '-11000', compensated: '-11000', remaining: '0' },
    ]);
  });

  it('снятое назначение открытого месяца: старый расход не остаётся', async () => {
    const { project: next, member, version } = await secondProject();
    const period = next.latestPeriod.id;
    await s.recalc(DEC, 'dec-2');
    const cost = async () =>
      t.prisma.adwavePayrollPart.count({
        where: {
          periodId: period,
          item: { run: { status: { not: 'SUPERSEDED' } } },
        },
      });
    expect(await cost()).toBeGreaterThan(0);
    await s.ops
      .post(`/project-assignments/${member}/end`, {
        version,
        endsOn: '2026-12-03',
      })
      .expect(200);
    await drain();
    expect((await refresh(DEC)).changes[0]?.sourceType).toBe('TEAM');
    const [last] = await t.prisma.adwavePayrollPart.findMany({
      where: {
        periodId: period,
        item: { run: { status: { not: 'SUPERSEDED' } } },
      },
    });
    expect(last?.days).toBeLessThanOrEqual(3);
  });

  it('наступила дата старта: нулевое начисление обновляется без правки', async () => {
    const { project } = await secondProject();
    await t.prisma.projectPeriod.update({
      where: { id: project.latestPeriod.id },
      data: { startsOn: new Date('2026-12-10') },
    });
    const refresher = t.app.get(AdwavePayrollRefresher);
    await refresher.sweep();
    await drain();
    const waiting = (await refresh(DEC)).requestedRevision;
    clock.at = new Date('2026-12-10T08:00:00Z');
    await refresher.sweep();
    await drain();
    const started = await refresh(DEC);
    expect(started).toMatchObject({
      state: 'CURRENT',
      requestedRevision: waiting + 1,
    });
    expect(started.changes[0]?.sourceType).toBe('DATE');
    await refresher.sweep();
    expect((await refresh(DEC)).requestedRevision).toBe(waiting + 1);
  });

  it('несуществующая и чужая версия расчёта — конфликт, а не смесь', async () => {
    const response = await s.ceo.get(
      `/finance/project-economics/${periodId}/breakdown?runId=${s.project.id}`,
    );
    expect(response.status).toBe(409);
    expect(errorOf(response).code).toBe('ADWAVE_PAYROLL_CONFLICT');
  });

  /** Сумма частей сотрудника за весь срок периода. */
  async function part(actor: Actor) {
    return (
      await breakdown(s.ceo, `&kind=PART&employeeId=${actor.employee.id}`)
    ).total;
  }

  /** Второй проект того же таргетолога в открытом декабре. */
  async function secondProject() {
    const accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    const { project } = await signedProject(t, s.ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    await t.prisma.projectPeriod.update({
      where: { id: project.latestPeriod.id },
      data: {
        startsOn: new Date('2026-12-01'),
        endsOn: new Date('2026-12-31'),
        prolongationDueOn: new Date('2026-12-21'),
      },
    });
    const current = dataOf<ProjectView>(
      await s.ops.get(`/projects/${project.id}`).expect(200),
    );
    await s.ops
      .post(`/projects/${project.id}/assignments`, {
        version: current.version,
        employeeId: s.target.employee.id,
        projectRoleId: s.target.projectRole.id,
        validFrom: '2026-12-01',
      })
      .expect(201);
    const member = await t.prisma.projectAssignment.findFirstOrThrow({
      where: { projectId: project.id, employeeId: s.target.employee.id },
    });
    return { project, member: member.id, version: member.version };
  }
});
