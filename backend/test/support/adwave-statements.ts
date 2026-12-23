import { Role } from './roles';
import type { TestApp } from './app';
import { dataOf } from './http';
import { salesActor } from './sales';
import { createRole, loginWithRole } from './role-settings';
import { createService } from './factories';
import { type ProjectView, projectActor, signedProject } from './projects';

export type Actor = Awaited<ReturnType<typeof projectActor>>;
interface Value {
  code: string;
  state: string;
  amount: string | null;
  percent: string | null;
  serviceId?: string | null;
}
export interface Statement {
  id: string;
  status: string;
  revision: number;
  needsRecalculation: boolean;
  blockers: string[];
  actions: string[];
  totals: { preliminary: string; future: string; employees: number } | null;
  carryoverCount: number | null;
  events: {
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
  }[];
}
export interface Rows {
  revision: number;
  selectedPreliminary: string;
  items: {
    employeeId: string;
    preliminary: string;
    roles: { projects: { parts: { month: string; amount: string }[] }[] }[];
  }[];
  meta: { total: number };
}

const QUALITY = [
  { lower: 0, upper: 6, percent: '0' },
  { lower: 7, upper: 9, percent: '50' },
  { lower: 10, upper: 12, percent: '70' },
  { lower: 13, upper: 15, percent: '100' },
];
const SALARY = [
  { lower: 1, upper: 7, amount: '250000' },
  { lower: 8, upper: null, amount: '330000' },
];
const FULL = {
  initiative: 3,
  launches: 3,
  creatives: 3,
  communication: 3,
  metrics: 3,
};
// 8 баллов из 15: 50 % максимума за качество
export const EIGHT = {
  initiative: 2,
  launches: 2,
  creatives: 2,
  communication: 1,
  metrics: 1,
};
export const NOV = '2026-11-01';
export const DEC = '2026-12-01';

/**
 * Контрольный набор ТЗ 2.3–2.4 на тестовой базе: схемы ноября, DR.ZUB 02.11–01.12 (21 из 22
 * рабочих дней — в ноябре), таргетолог Middle и тимлид с условиями и оценками, расчёт ноября.
 * Утверждение, закрытие, поправки и выгрузка по умолчанию никому не выданы (ADR-29):
 * approver — подготовка и утверждение, decider — ещё закрытие, выгрузка и поправки.
 */
export async function adwaveNovember(t: TestApp) {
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
    const query = new URLSearchParams({ roleCode, date: NOV });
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
        validFrom: NOV,
        schemeId: proposal.scheme?.id ?? null,
        // Норматив проектов: делитель доли оклада в экономике (ТЗ 2.6)
        ...(roleCode === 'TEAM_LEAD' ? { plannedProjects: 10 } : {}),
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
  const evaluate = (actor: Actor, version: number, scores = FULL) =>
    lead.api.put(`/project-periods/${project.latestPeriod.id}/adwave-quality`, {
      employeeId: actor.employee.id,
      projectRoleId: actor.projectRole.id,
      scores,
      bonusDecision: true,
      version,
    });
  async function recalc(month: string, key: string) {
    const state = dataOf<{ current: { version: number } | null }>(
      await financier.get(`/adwave-payroll/months/${month}`).expect(200),
    );
    return dataOf<{ id: string; status: string }>(
      await financier
        .post('/adwave-payroll/runs', {
          month,
          idempotencyKey: key,
          expectedVersion: state.current?.version,
        })
        .expect(201),
    );
  }
  const statement = async (id: string, as = financier) =>
    dataOf<Statement>(
      await as.get(`/adwave-payroll/statements/${id}`).expect(200),
    );
  const incoming = async (runId: string, employeeId: string) =>
    dataOf<{ items: { employeeId: string; incoming: string }[] }>(
      await financier
        .get(`/adwave-payroll/runs/${runId}/employees?limit=50`)
        .expect(200),
    ).items.find((r) => r.employeeId === employeeId)?.incoming;

  const ceo = (await salesActor(t, [Role.CEO])).api;
  const ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
  const accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  const financier = (await salesActor(t, [Role.FINANCIER])).api;
  // Утверждение, закрытие, поправки и выгрузка по умолчанию никому не выданы (ADR-29)
  const base = [
    { resource: 'accruals', level: 'BASIS', scope: 'ALL' },
    { resource: 'accrual_calculation', level: 'ALLOWED', scope: 'ALL' },
    { resource: 'accrual_approval', level: 'ALLOWED', scope: 'ALL' },
  ];
  const approver = (
    await loginWithRole(t, (await createRole(ceo, { grants: base })).id)
  ).api;
  const decider = (
    await loginWithRole(
      t,
      (
        await createRole(ceo, {
          grants: [
            ...base,
            {
              resource: 'accrual_period_close',
              level: 'ALLOWED',
              scope: 'ALL',
            },
            { resource: 'accrual_export', level: 'ALLOWED', scope: 'ALL' },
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
  const tiktok = (
    await createService(t.prisma, {
      name: 'Таргет + ТикТок',
      directionId: t.directions.ADWAVE,
    })
  ).id;
  const targetService = (
    await createService(t.prisma, {
      name: 'Таргет',
      directionId: t.directions.ADWAVE,
    })
  ).id;
  await publish({
    name: 'Таргетолог Middle',
    roleCode: 'TARGETOLOGIST',
    grade: 'MIDDLE',
    validFrom: NOV,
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
    validFrom: NOV,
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
  const { project } = await signedProject(t, ops, accountant, {
    directionId: t.directions.ADWAVE,
  });
  // DR.ZUB: 02.11–01.12, 21 из 22 рабочих дней — в ноябре, 1 — в декабре
  await t.prisma.projectPeriod.update({
    where: { id: project.latestPeriod.id },
    data: {
      startsOn: new Date('2026-11-02'),
      endsOn: new Date('2026-12-01'),
      prolongationDueOn: new Date('2026-11-02'),
    },
  });
  const target = await projectActor(t, Role.PERFORMER, {
    directionId: t.directions.ADWAVE,
    projectRoleCode: 'TARGETOLOGIST',
  });
  const lead = await projectActor(t, Role.TEAM_LEAD, {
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
  await evaluate(target, 0).expect(200);
  await evaluate(lead, 0).expect(200);
  await recalc(NOV, 'nov-1');
  return {
    ceo,
    ops,
    financier,
    approver,
    decider,
    project,
    target,
    lead,
    evaluate,
    recalc,
    statement,
    incoming,
  };
}
