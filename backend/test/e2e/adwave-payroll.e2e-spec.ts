import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createRole, loginWithRole } from '../support/role-settings';
import { createService } from '../support/factories';
import { ensureAccrualPeriod } from '../support/finance';
import {
  type ProjectView,
  projectActor,
  signedProject,
} from '../support/projects';

/**
 * ТЗ 2.2 AdWave: оценка качества, проверка данных, расчёт месяца, свод и расшифровка,
 * поправки, повтор и пересчёт без дублей, закрытый месяц и доступ к чужим суммам.
 */
type Actor = Awaited<ReturnType<typeof projectActor>>;
interface Value {
  code: string;
  state: string;
  amount: string | null;
  percent: string | null;
  serviceId?: string | null;
}
interface Run {
  id: string;
  status: string;
  stale: boolean;
  version: number;
  employeeCount: number;
  issueCount: number;
  totals: {
    newParts: string;
    salaries: string;
    preliminary: string;
    future: string;
  };
}
interface Row {
  employeeId: string;
  newParts: string;
  salary: string;
  penalties: string;
  monthTotal: string;
  preliminary: string;
  complete: boolean;
}
interface Detail {
  totals: { monthTotalRounded: string };
  items: {
    fullAmount: string;
    components: { code: string; amount: string | null; zeroReason?: string }[];
    parts: {
      month: string;
      days: number;
      periodDays: number;
      rounded: string;
    }[];
  }[];
  salary: { amount: string; projectIds: string[] } | null;
}

const QUALITY = [
  { lower: 0, upper: 6, percent: '0' },
  { lower: 7, upper: 9, percent: '50' },
  { lower: 10, upper: 12, percent: '70' },
  { lower: 13, upper: 15, percent: '100' },
];
const SALARY = [
  { lower: 1, upper: 7, amount: '250000' },
  { lower: 8, upper: 10, amount: '330000' },
  { lower: 11, upper: 15, amount: '430000' },
  { lower: 16, upper: null, amount: '500000' },
];
const FULL = {
  initiative: 3,
  launches: 3,
  creatives: 3,
  communication: 3,
  metrics: 3,
};

describe('AdWave 2.2: расчёт зарплаты за месяц', () => {
  let t: TestApp;
  let ceo: ApiClient;
  let ops: ApiClient;
  let accountant: ApiClient;
  let financier: ApiClient;
  let adjuster: ApiClient;
  let tiktok: string;
  let targetService: string;
  let ceoUserId: string;
  let project: ProjectView;
  let target: Actor;
  let lead: Actor;
  let first: Run;

  const set = (
    code: string,
    value: string,
    unit: 'amount' | 'percent' = 'amount',
  ) => ({
    code,
    state: 'SET',
    [unit]: value,
    ...(code === 'TIKTOK' ? { serviceId: tiktok } : {}),
  });
  async function publish(body: Record<string, unknown>) {
    const draft = dataOf<{ id: string; version: number }>(
      await ceo.post('/finance/adwave-schemes', body).expect(201),
    );
    await ceo
      .post(`/finance/adwave-schemes/${draft.id}/publish`, {
        version: draft.version,
        reason: 'Согласовано',
      })
      .expect(200);
  }
  async function agree(actor: Actor, grade: string | null, roleCode: string) {
    const query = new URLSearchParams({ roleCode, date: '2026-11-01' });
    if (grade) query.set('grade', grade);
    const proposal = dataOf<{ scheme: { id: string } | null; values: Value[] }>(
      await ops
        .get(
          `/employees/${actor.employee.id}/adwave-terms/proposal?${query.toString()}`,
        )
        .expect(200),
    );
    await ops
      .post(`/employees/${actor.employee.id}/adwave-terms`, {
        roleCode,
        grade,
        validFrom: '2026-11-01',
        schemeId: proposal.scheme?.id ?? null,
        reason: 'Согласовано с сотрудником',
        values: proposal.values.map((v) => ({
          code: v.code,
          state: v.state,
          amount: v.amount,
          percent: v.percent,
          serviceId: v.serviceId ?? null,
        })),
      })
      .expect(201);
  }
  async function assign(actor: Actor) {
    const current = dataOf<ProjectView>(
      await ops.get(`/projects/${project.id}`).expect(200),
    );
    await ops
      .post(`/projects/${project.id}/assignments`, {
        version: current.version,
        employeeId: actor.employee.id,
        projectRoleId: actor.projectRole.id,
        validFrom: '2026-11-02',
      })
      .expect(201);
  }
  const evaluate = (
    actor: Actor,
    bonusDecision: boolean | null,
    version = 0,
    scores = FULL,
  ) =>
    lead.api.put(`/project-periods/${project.latestPeriod.id}/adwave-quality`, {
      employeeId: actor.employee.id,
      projectRoleId: actor.projectRole.id,
      scores,
      bonusDecision,
      version,
    });
  const run = (key: string, expectedVersion?: number, status = 201) =>
    financier
      .post('/adwave-payroll/runs', {
        month: '2026-11-01',
        idempotencyKey: key,
        expectedVersion,
      })
      .expect(status);
  const rows = async (runId: string) =>
    dataOf<{ items: Row[] }>(
      await financier
        .get(`/adwave-payroll/runs/${runId}/employees?limit=50`)
        .expect(200),
    ).items;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    const ceoActor = await salesActor(t, [Role.CEO]);
    ceo = ceoActor.api;
    ceoUserId = ceoActor.user.id;
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    financier = (await salesActor(t, [Role.FINANCIER])).api;
    // Поправки по умолчанию никому не выданы (ADR-29): настраиваемая роль только с ними
    adjuster = (
      await loginWithRole(
        t,
        (
          await createRole(ceo, {
            grants: [
              { resource: 'accruals', level: 'BASIS', scope: 'ALL' },
              {
                resource: 'accrual_adjustments',
                level: 'ALLOWED',
                scope: 'ALL',
              },
            ],
          })
        ).id,
      )
    ).api;
    tiktok = (
      await createService(t.prisma, {
        name: 'Таргет + ТикТок',
        directionId: t.directions.ADWAVE,
      })
    ).id;
    targetService = (
      await createService(t.prisma, {
        name: 'Таргет',
        directionId: t.directions.ADWAVE,
      })
    ).id;
    await publish({
      name: 'Таргетолог Middle',
      roleCode: 'TARGETOLOGIST',
      grade: 'MIDDLE',
      validFrom: '2026-11-01',
      reason: 'Контрольный набор ноября',
      components: [
        set('FIXED', '30000'),
        set('TIKTOK', '5000'),
        set('RENEWAL', '18000'),
        set('RENEWAL_LEFT', '9000'),
        set('TEMP_RENEWAL', '10000'),
        set('QUALITY_MAX', '22000'),
        set('QUALITY_LEFT', '11000'),
        set('THIRD_PERIOD', '10000'),
        set('KPI_PERCENT', '5', 'percent'),
      ],
      tiers: QUALITY,
    });
    await publish({
      name: 'Тимлид',
      roleCode: 'TEAM_LEAD',
      validFrom: '2026-11-01',
      reason: 'Контрольный набор ноября',
      components: [
        set('FIXED', '0'),
        set('TIKTOK', '8000'),
        set('RENEWAL', '15000'),
        set('RENEWAL_LEFT', '7500'),
        set('TEMP_RENEWAL', '10000'),
        set('QUALITY_MAX', '20000'),
        set('QUALITY_LEFT', '10000'),
        set('THIRD_PERIOD', '20000'),
        set('KPI_PERCENT', '10', 'percent'),
      ],
      tiers: SALARY,
    });
    ({ project } = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    }));
    // DR.ZUB: 02.11–01.12, 21 из 22 рабочих дней — в ноябре
    await t.prisma.projectPeriod.update({
      where: { id: project.latestPeriod.id },
      data: {
        startsOn: new Date('2026-11-02'),
        endsOn: new Date('2026-12-01'),
        prolongationDueOn: new Date('2026-11-02'),
      },
    });
    target = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: 'TARGETOLOGIST',
    });
    if (target.projectRole.specializationId)
      await t.prisma.employeeSpecialization.update({
        where: {
          employeeId_specializationId: {
            employeeId: target.employee.id,
            specializationId: target.projectRole.specializationId,
          },
        },
        data: { level: 'MIDDLE' },
      });
    lead = await projectActor(t, Role.TEAM_LEAD, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: 'TEAM_LEAD',
    });
    await agree(target, 'MIDDLE', 'TARGETOLOGIST');
    await agree(lead, null, 'TEAM_LEAD');
    await assign(target);
    await assign(lead);
    await t.prisma.project.update({
      where: { id: project.id },
      data: { responsibleUserId: lead.user.id },
    });
    await lead.api
      .put(`/project-periods/${project.latestPeriod.id}/adwave-facts`, {
        serviceId: targetService,
        projectAmount: '300000',
        reason: 'Договор',
      })
      .expect(200);
  });
  afterAll(async () => {
    await t.close();
  });

  it('проверка данных показывает пропуски со ссылкой и действием, начислений не меняет', async () => {
    const check = dataOf<{
      status: string;
      issues: { code: string; action: string; employeeId?: string }[];
    }>(
      await financier.get('/adwave-payroll/check?month=2026-11-15').expect(200),
    );
    expect(check.status).toBe('NEEDS_CLARIFICATION');
    expect(check.issues).toContainEqual(
      expect.objectContaining({
        code: 'QUALITY_DECISION_MISSING',
        action: 'EDIT_QUALITY',
        employeeId: target.employee.id,
      }),
    );
    expect(await t.prisma.adwavePayrollRun.count()).toBe(0);
  });

  it('оценку сохраняет ответственный по ID; повтор той же версии отклоняется', async () => {
    expect(
      errorOf(
        await evaluate(target, true, 0, { ...FULL, metrics: 4 }).expect(400),
      ).code,
    ).toBeDefined();
    const saved = dataOf<{ version: number; affectedMonths: string[] }>(
      await evaluate(target, true).expect(200),
    );
    expect(saved).toMatchObject({
      version: 1,
      affectedMonths: ['2026-11-01', '2026-12-01'],
    });
    expect(errorOf(await evaluate(target, true).expect(409)).code).toBe(
      'CONCURRENT_MODIFICATION',
    );
    await evaluate(lead, true).expect(200);
    const list = dataOf<
      {
        employeeId: string;
        evaluation: { total: number } | null;
        sharePercent: string | null;
      }[]
    >(
      await lead.api
        .get(`/project-periods/${project.latestPeriod.id}/adwave-quality`)
        .expect(200),
    );
    expect(list.find((m) => m.employeeId === target.employee.id)).toMatchObject(
      {
        evaluation: { total: 15 },
        sharePercent: '100',
      },
    );
    expect(JSON.stringify(list)).not.toMatch(/22000|amount/);
  });

  it('расчёт: DR.ZUB Middle 70 000 → 66 818 в ноябре и 3 182 в декабре; оклад тимлида один раз', async () => {
    first = dataOf<Run>(await run('nov-1'));
    expect(first).toMatchObject({
      status: 'DRAFT',
      employeeCount: 2,
      issueCount: 0,
    });
    const table = await rows(first.id);
    expect(
      table.find((r) => r.employeeId === target.employee.id),
    ).toMatchObject({
      newParts: '66818',
      complete: true,
    });
    expect(table.find((r) => r.employeeId === lead.employee.id)).toMatchObject({
      salary: '250000',
      newParts: '33409',
      monthTotal: '283409',
    });
    const detail = dataOf<Detail>(
      await financier
        .get(`/adwave-payroll/runs/${first.id}/employees/${target.employee.id}`)
        .expect(200),
    );
    expect(detail.items[0]?.fullAmount).toBe('70000');
    expect(detail.items[0]?.components.map((c) => [c.code, c.amount])).toEqual([
      ['FIXED', '30000'],
      ['TIKTOK', '0'],
      ['RENEWAL', '18000'],
      ['QUALITY', '22000'],
      ['KPI', '0'],
      ['THIRD_PERIOD', '0'],
    ]);
    expect(
      detail.items[0]?.parts.map((p) => [
        p.month,
        p.days,
        p.periodDays,
        p.rounded,
      ]),
    ).toEqual([
      ['2026-11-01', 21, 22, '66818'],
      ['2026-12-01', 1, 22, '3182'],
    ]);
  });

  it('повтор с тем же ключом не создаёт запуск; без версии черновика — конфликт', async () => {
    expect(dataOf<Run>(await run('nov-1')).id).toBe(first.id);
    expect(errorOf(await run('nov-2', undefined, 409)).code).toBe(
      'ADWAVE_PAYROLL_CONFLICT',
    );
    expect(await t.prisma.adwavePayrollRun.count()).toBe(1);
  });

  it('10: штраф отмечает черновик «Нужен пересчёт», пересчёт заменяет его без удвоения', async () => {
    await adjuster
      .post('/adwave-payroll/adjustments', {
        employeeId: target.employee.id,
        targetMonth: '2026-11-01',
        kind: 'PENALTY',
        amount: '-5000',
        reason: 'Штраф',
      })
      .expect(422);
    expect(
      errorOf(
        await financier
          .post('/adwave-payroll/adjustments', {
            employeeId: target.employee.id,
            targetMonth: '2026-11-01',
            kind: 'PENALTY',
            amount: '5000',
            reason: 'Срыв запуска',
          })
          .expect(403),
      ).code,
    ).toBe('FORBIDDEN');
    await adjuster
      .post('/adwave-payroll/adjustments', {
        employeeId: target.employee.id,
        targetMonth: '2026-11-01',
        kind: 'PENALTY',
        amount: '5000',
        reason: 'Срыв запуска',
      })
      .expect(201);
    const month = dataOf<{ current: Run }>(
      await financier.get('/adwave-payroll/months/2026-11-01').expect(200),
    );
    expect(month.current).toMatchObject({ id: first.id, stale: true });
    const second = dataOf<Run>(await run('nov-3', month.current.version));
    const again = dataOf<Run>(await run('nov-4', second.version));
    for (const id of [second.id, again.id])
      expect(
        (await rows(id)).find((r) => r.employeeId === target.employee.id),
      ).toMatchObject({
        penalties: '5000',
        monthTotal: '61818',
      });
    const runs = await t.prisma.adwavePayrollRun.findMany({
      orderBy: { createdAt: 'asc' },
    });
    expect(runs.map((r) => r.status)).toEqual([
      'SUPERSEDED',
      'SUPERSEDED',
      'DRAFT',
    ]);
  });

  it('11: чужие суммы недоступны по прямому ID', async () => {
    const outsider = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
    });
    await outsider.api
      .get(`/adwave-payroll/runs/${first.id}/employees/${target.employee.id}`)
      .expect(403);
    await target.api
      .get(`/adwave-payroll/runs/${first.id}/employees`)
      .expect(403);
  });

  it('роль вне расчёта: участник назван, экономика неполная; поправка по проекту закрывает', async () => {
    const designer = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: 'DESIGNER',
    });
    const uncovered = async (month = '2026-11-01') =>
      dataOf<{ uncovered: { employeeId: string }[] }>(
        await financier.get(`/adwave-payroll/months/${month}`).expect(200),
      ).uncovered;
    const reasons = async () =>
      dataOf<{ actual: { reasons?: string[] } }>(
        await ops
          .get(`/finance/project-economics/${project.latestPeriod.id}`)
          .expect(200),
      ).actual.reasons;
    expect(await uncovered()).toEqual([]);
    expect(await reasons()).not.toContain('ROLE_NOT_CALCULATED');
    // Сейчас такую роль не назначить (ADR-39): участник остался с прежних времён
    await t.prisma.projectAssignment.create({
      data: {
        projectId: project.id,
        employeeId: designer.employee.id,
        projectRoleId: designer.projectRole.id,
        stage: 'CONFIRMED',
        validFrom: new Date('2026-11-02'),
        assignedById: ceoUserId,
      },
    });
    expect(await uncovered()).toEqual([
      expect.objectContaining({
        code: 'ROLE_NOT_CALCULATED',
        action: 'ADD_ADJUSTMENT',
        employeeId: designer.employee.id,
        employeeName: designer.employee.fullName,
        projectId: project.id,
      }),
    ]);
    // Период заканчивается 01.12: в январе участника уже нет
    expect(await uncovered('2027-01-01')).toEqual([]);
    expect(await reasons()).toContain('ROLE_NOT_CALCULATED');

    await adjuster
      .post('/adwave-payroll/adjustments', {
        employeeId: designer.employee.id,
        projectId: project.id,
        targetMonth: '2026-11-01',
        kind: 'ADJUSTMENT',
        amount: '180000',
        reason: 'Дизайн проекта',
      })
      .expect(201);
    const active = dataOf<{ current: Run }>(
      await financier.get('/adwave-payroll/months/2026-11-01').expect(200),
    ).current;
    const next = dataOf<Run>(await run('nov-designer', active.version));
    expect(
      (await rows(next.id)).find((r) => r.employeeId === designer.employee.id),
    ).toMatchObject({ monthTotal: '180000' });
    expect(await uncovered()).toEqual([]);
    expect(await reasons()).not.toContain('ROLE_NOT_CALCULATED');
  });

  it('12: подтверждённый месяц — только для чтения', async () => {
    await ensureAccrualPeriod(t.prisma, '2026-10-01');
    await t.prisma.accrualPeriod.update({
      where: { month: new Date('2026-10-01') },
      data: {
        status: 'CONFIRMED',
        confirmedById: ceoUserId,
        confirmedAt: new Date('2026-11-05T08:00:00Z'),
      },
    });
    expect(
      errorOf(
        await financier
          .post('/adwave-payroll/runs', {
            month: '2026-10-01',
            idempotencyKey: 'oct',
          })
          .expect(409),
      ).code,
    ).toBe('ADWAVE_PAYROLL_MONTH_LOCKED');
  });

  it('проекты AdWave не попадают в общий расчёт начислений месяца', async () => {
    const preview = dataOf<{
      items: { calculated: { assignmentId: string | null } | null }[];
    }>(
      await financier
        .post('/finance/accrual-periods/2026-11-01/preview', {})
        .expect(200),
    );
    const adwave = await t.prisma.projectAssignment.findMany({
      where: { projectId: project.id },
      select: { id: true },
    });
    const ids = new Set(adwave.map((a) => a.id));
    expect(
      preview.items.filter(
        (i) => i.calculated?.assignmentId && ids.has(i.calculated.assignmentId),
      ),
    ).toEqual([]);
  });
});
