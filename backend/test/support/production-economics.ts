import type { Prisma } from '@prisma/client';
import { Role } from './roles';
import type { TestApp } from './app';
import { createPaymentTerm } from './factories';
import { calculationSetup } from './calculations';
import { accrualData, ensureAccrualPeriod } from './finance';
import { type ApiClient, dataOf } from './http';
import { projectActor, signedProject } from './projects';
import { createRole, loginWithRole } from './role-settings';
import { salesActor } from './sales';

type Actor = Awaited<ReturnType<typeof projectActor>>;

/**
 * Три проекта ТЗ 3.4–3.5 §7 в заданном месяце: А — с планом и всеми статьями, Б — без плана
 * и с отрицательной маржей, В — со ставкой, которая не согласована. Месяц — свой у каждого
 * файла: база общая.
 */
export async function productionProjects(t: TestApp, month: string) {
  const start = new Date(month);
  const end = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  );
  const director = await salesActor(t, [Role.CEO]);
  const ceo = director.api;
  const ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
  const accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  const financier = (await salesActor(t, [Role.FINANCIER])).api;
  await calculationSetup(t);
  await ensureAccrualPeriod(t.prisma, month);
  const parameters = await t.prisma.financialParameterSet.findFirstOrThrow({
    where: { status: 'ACTIVE' },
  });
  const unit = await t.prisma.workUnit.findFirstOrThrow();
  const roles = await t.prisma.projectRole.findMany({
    where: { code: { in: ['SMM', 'VIDEO_EDITOR', 'VIDEOGRAPHER'] } },
  });
  const roleId = (code: string) => roles.find((r) => r.code === code)?.id ?? '';

  const project = async (check: string) => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const { project: created } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
      scope: [
        {
          name: 'Ведение',
          workUnitId: unit.id,
          volume: '8',
          unitPrice: check,
        },
      ],
    });
    await t.prisma.projectPeriod.updateMany({
      where: { projectId: created.id },
      data: { startsOn: start, endsOn: end, prolongationDueOn: start },
    });
    const period = await t.prisma.projectPeriod.findFirstOrThrow({
      where: { projectId: created.id },
    });
    return { id: created.id, periodId: period.id };
  };
  const assign = async (projectId: string, actor: Actor) => {
    const { version } = dataOf<{ version: number }>(
      await ops.get(`/projects/${projectId}`).expect(200),
    );
    return dataOf<{ id: string }>(
      await ops
        .post(`/projects/${projectId}/assignments`, {
          version,
          employeeId: actor.employee.id,
          projectRoleId: actor.projectRole.id,
          validFrom: month,
        })
        .expect(201),
    ).id;
  };
  const accrue = (
    employeeId: string,
    of: { id: string; periodId: string },
    amount: string,
    overrides: Partial<Prisma.AccrualUncheckedCreateInput> = {},
  ) =>
    t.prisma.accrual.create({
      data: accrualData(employeeId, director.user.id, {
        accrualMonth: start,
        projectId: of.id,
        projectPeriodId: of.periodId,
        amount,
        amountKzt: amount,
        ...overrides,
      }),
    });
  const approved = {
    status: 'APPROVED' as const,
    approvedById: director.user.id,
    approvedAt: end,
  };
  const byWork = async (actor: Actor) =>
    createPaymentTerm(t.prisma, actor.employee.id, {
      scheme: 'PER_UNIT',
      fixedAmount: null,
      workUnitId: unit.id,
      unitRate: '5500.00',
    });

  const a = await project('900000');
  const smm = await projectActor(t, Role.PERFORMER);
  await createPaymentTerm(t.prisma, smm.employee.id, {
    scheme: 'FIXED_PLUS_PER_PROJECT',
    fixedAmount: '300000.00',
    perProjectAmount: '70000.00',
    plannedProjectsPerPerson: 5,
  });
  const cutter = await projectActor(t, Role.PERFORMER, {
    projectRoleCode: 'VIDEO_EDITOR',
  });
  await byWork(cutter);
  const studio = await projectActor(t, Role.PERFORMER, {
    projectRoleCode: 'VIDEOGRAPHER',
  });
  await t.prisma.employee.update({
    where: { id: studio.employee.id },
    data: { category: 'FREELANCER', userId: null },
  });
  await byWork(studio);
  await assign(a.id, smm);
  const cutting = await assign(a.id, cutter);
  const shooting = await assign(a.id, studio);
  const cuts = [];
  for (const amount of ['3500', '5500', '5500', '7500'])
    cuts.push(
      await accrue(cutter.employee.id, a, amount, { assignmentId: cutting }),
    );
  const shoot = await accrue(studio.employee.id, a, '45000', {
    assignmentId: shooting,
    ...approved,
  });
  await accrue(studio.employee.id, a, '-5000', {
    kind: 'ADJUSTMENT',
    assignmentId: shooting,
    adjustsAccrualId: shoot.id,
  });
  // План: ФОТ 142 000 и подряд 40 000; получатели в калькуляторе указаны
  const line = (role: string, employeeId: string, total: string) => ({
    projectRoleId: roleId(role),
    employeeId,
    participates: true,
    salary: '0',
    plannedProjects: '1',
    ratePerProject: total,
    fixedShare: '0',
    lineTotal: total,
  });
  await t.prisma.economicsCalculation.create({
    data: {
      projectPeriodId: a.periodId,
      parameterSetId: parameters.id,
      checkAmount: '900000',
      taxRate: '0.03',
      plannedProjectsCount: 5,
      avgAgencyCheck: '2560000',
      plannedRevenue: '12800000',
      adminExpensesTotal: '4400000',
      fotTotal: '182000',
      taxAmount: '27000',
      adminShare: '309375',
      margin: '381625',
      marginPct: '0.4240277778',
      formulaVersion: 'economics-v1',
      calculatedById: director.user.id,
      lineCount: 3,
      lines: {
        create: [
          line('SMM', smm.employee.id, '130000'),
          line('VIDEO_EDITOR', cutter.employee.id, '12000'),
          line('VIDEOGRAPHER', studio.employee.id, '40000'),
        ],
      },
    },
  });

  const b = await project('300000');
  await accrue(cutter.employee.id, b, '217875', approved);

  const c = await project('200000');
  const newcomer = await projectActor(t, Role.PERFORMER);
  await assign(c.id, newcomer);

  await financier
    .post(`/finance/accrual-periods/${month}/calculate`)
    .expect(200);

  const role = async (extra: object[]) =>
    createRole(ceo, {
      grants: [
        { resource: 'analytics', level: 'READ', scope: 'ALL' },
        { resource: 'projects', level: 'READ', scope: 'ALL' },
        { resource: 'project_finance', level: 'READ', scope: 'ALL' },
        ...extra,
      ],
    });
  const EXPORT = {
    resource: 'accrual_export',
    level: 'ALLOWED',
    scope: 'ALL',
  };
  const login = async (extra: object[]): Promise<ApiClient> =>
    (await loginWithRole(t, (await role(extra)).id)).api;
  return {
    ceo,
    financier,
    performer: smm.api,
    /** Видит суммы, но не основания начислений: людей и ставки */
    marginOnly: await login([]),
    exporter: await login([
      { resource: 'accruals', level: 'BASIS', scope: 'ALL' },
      EXPORT,
    ]),
    a,
    b,
    c,
    cuts,
    shoot,
    smm,
    studio,
    accrue,
    approved,
    shooting,
  };
}
