import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createPaymentTerm } from '../support/factories';
import { createRole, loginWithRole } from '../support/role-settings';
import { projectActor, signedProject } from '../support/projects';
import { calculationSetup } from '../support/calculations';
import { ensureAccrualPeriod } from '../support/finance';

/** Месяц только этого файла: база общая для всех e2e-тестов. */
const MONTH = '2028-01-01';
const MONTH_DATE = new Date(MONTH);

interface Economics {
  projectPeriodId: string;
  checkKzt: string | null;
  plan: { fotTotal: string; margin: string } | null;
  actual: Record<string, unknown> & { status: string };
  deviation: { fotTotal: string; margin: string } | null;
  fot?: {
    employeeId: string;
    kind: string;
    status: string;
    amountKzt: string;
  }[];
  salaryShares?: { employeeId: string; month: string; salaryKzt: string }[];
}
interface Page<T> {
  items: T[];
  meta: { total: number };
}

/**
 * ТЗ финансов §8, ADR-29 D7: план договорного периода против расчётного факта по
 * начислениям. Контроль Excel B24:B29: чек 1 800 000, ФОТ 802 500, налог 54 000,
 * адм. доля 618 750, маржа 324 750. План — тот же профиль с ФОТ 780 000.
 */
describe('Финансы: экономика проекта', () => {
  let t: TestApp;
  let ceo: ApiClient;
  let marginOnly: ApiClient;
  let performer: ApiClient;
  let projectId: string;
  let periodId: string;
  let directionId: string;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2028-02-05T08:00:00Z')),
    });
    const director = await salesActor(t, [Role.CEO]);
    ceo = director.api;
    const ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    const accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    marginOnly = (
      await loginWithRole(
        t,
        (
          await createRole(ceo, {
            grants: [
              { resource: 'projects', level: 'READ', scope: 'ALL' },
              { resource: 'project_finance', level: 'READ', scope: 'ALL' },
            ],
          })
        ).id,
      )
    ).api;
    await calculationSetup(t);
    const unit = await t.prisma.workUnit.findFirstOrThrow();
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
      scope: [
        {
          name: 'Ведение',
          workUnitId: unit.id,
          volume: '8',
          unitPrice: '1800000',
        },
      ],
    });
    projectId = project.id;
    directionId = project.directionId;
    // Договорный период переносится в месяц этого файла
    await t.prisma.projectPeriod.updateMany({
      where: { projectId },
      data: {
        startsOn: MONTH_DATE,
        endsOn: new Date('2028-01-31'),
        prolongationDueOn: new Date('2028-01-21'),
      },
    });
    const period = await t.prisma.projectPeriod.findFirstOrThrow({
      where: { projectId },
    });
    periodId = period.id;
    const parameters = await t.prisma.financialParameterSet.findFirstOrThrow({
      where: { status: 'ACTIVE' },
    });
    // План: зафиксированный расчёт периода (Dev 2), здесь — контрольные значения
    await t.prisma.economicsCalculation.create({
      data: {
        projectPeriodId: periodId,
        parameterSetId: parameters.id,
        checkAmount: '1800000',
        taxRate: '0.03',
        plannedProjectsCount: 5,
        avgAgencyCheck: '2560000',
        plannedRevenue: '12800000',
        adminExpensesTotal: '4400000',
        fotTotal: '780000',
        taxAmount: '54000',
        adminShare: '618750',
        margin: '347250',
        marginPct: '0.1929166667',
        formulaVersion: 'economics-v1',
        calculatedById: director.user.id,
        lineCount: 1,
        lines: {
          create: {
            projectRoleId: (await t.prisma.projectRole.findFirstOrThrow()).id,
            participates: true,
            salary: '0',
            plannedProjects: '1',
            ratePerProject: '780000',
            fixedShare: '0',
            lineTotal: '780000',
          },
        },
      },
    });

    await ensureAccrualPeriod(t.prisma, MONTH);
    const approved = {
      approvedById: director.user.id,
      approvedAt: new Date('2028-02-01T08:00:00Z'),
    };
    const members = [
      { salary: '600000.00', planned: 4, rate: '100000.00', approve: true },
      { salary: '450000.00', planned: 3, rate: '52500.00', approve: false },
      { salary: '700000.00', planned: 2, rate: null, approve: true },
    ];
    for (const member of members) {
      const actor = await projectActor(t, Role.PERFORMER);
      if (member === members[0]) performer = actor.api;
      const term = await createPaymentTerm(t.prisma, actor.employee.id, {
        scheme: 'FIXED',
        fixedAmount: member.salary,
        plannedProjectsPerPerson: member.planned,
      });
      const current = dataOf<{ version: number }>(
        await ops.get(`/projects/${projectId}`).expect(200),
      );
      const assignment = dataOf<{ id: string }>(
        await ops
          .post(`/projects/${projectId}/assignments`, {
            version: current.version,
            employeeId: actor.employee.id,
            projectRoleId: actor.projectRole.id,
            validFrom: MONTH,
          })
          .expect(201),
      );
      await t.prisma.accrual.create({
        data: {
          kind: 'SALARY',
          status: 'APPROVED',
          ...approved,
          employeeId: actor.employee.id,
          paymentTermId: term.id,
          accrualMonth: MONTH_DATE,
          currency: 'KZT',
          amount: member.salary,
          amountKzt: member.salary,
          idempotencyKey: `salary:${actor.employee.id}:2028-01`,
          createdById: director.user.id,
        },
      });
      if (member.rate)
        await t.prisma.accrual.create({
          data: {
            kind: 'PROJECT_RATE',
            status: member.approve ? 'APPROVED' : 'DRAFT',
            ...(member.approve
              ? {
                  ...approved,
                  basisConfirmedById: director.user.id,
                  basisConfirmedAt: approved.approvedAt,
                }
              : {}),
            employeeId: actor.employee.id,
            projectId,
            projectPeriodId: periodId,
            assignmentId: assignment.id,
            accrualMonth: MONTH_DATE,
            currency: 'KZT',
            amount: member.rate,
            amountKzt: member.rate,
            idempotencyKey: `project:${assignment.id}:2028-01`,
            createdById: director.user.id,
          },
        });
    }
  });
  afterAll(async () => {
    await t.close();
  });

  it('Excel B24:B29: план против расчётного факта и отклонение', async () => {
    const page = dataOf<Page<Economics>>(
      await ceo
        .get(`/finance/project-economics?projectId=${projectId}`)
        .expect(200),
    );
    expect(page.meta.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      projectPeriodId: periodId,
      checkKzt: '1800000.00',
      plan: { fotTotal: '780000.00', margin: '347250.00' },
      actual: {
        status: 'CALCULATED',
        fotApproved: '100000.00',
        fotPreliminary: '52500.00',
        salaryShare: '650000.00',
        fotTotal: '802500.00',
        taxAmount: '54000.00',
        adminShare: '618750.00',
        margin: '324750.00',
        marginPct: '0.1804166667',
      },
      deviation: { fotTotal: '22500.00', margin: '-22500.00' },
    });
    expect(page.items[0]).not.toHaveProperty('fot');
  });

  it('детализация: ФОТ по сотрудникам и оклады — только с правом на основания', async () => {
    const full = dataOf<Economics>(
      await ceo.get(`/finance/project-economics/${periodId}`).expect(200),
    );
    expect(full.salaryShares).toHaveLength(3);
    expect(
      full.fot?.map((g) => [g.kind, g.status, g.amountKzt]).sort(),
    ).toEqual([
      ['PROJECT_RATE', 'APPROVED', '100000.00'],
      ['PROJECT_RATE', 'DRAFT', '52500.00'],
    ]);
    const margin = dataOf<Economics>(
      await marginOnly
        .get(`/finance/project-economics/${periodId}`)
        .expect(200),
    );
    expect(margin.actual).toMatchObject({ margin: '324750.00' });
    expect(margin).not.toHaveProperty('fot');
    expect(margin).not.toHaveProperty('salaryShares');
  });

  it('сводка для аналитики: месяц × направление × вид × статус', async () => {
    const rows = dataOf<
      Page<{
        directionId: string | null;
        kind: string;
        status: string;
        count: number;
        amountKzt: string;
      }>
    >(
      await ceo
        .get(`/finance/accrual-summary?monthFrom=${MONTH}&monthTo=${MONTH}`)
        .expect(200),
    ).items;
    expect(rows).toContainEqual({
      accrualMonth: MONTH,
      directionId,
      kind: 'PROJECT_RATE',
      status: 'DRAFT',
      count: 1,
      amountKzt: '52500.00',
    });
    expect(
      rows.find(
        (row) =>
          row.directionId === null &&
          row.kind === 'SALARY' &&
          row.status === 'APPROVED',
      )?.count,
    ).toBeGreaterThanOrEqual(3);
    await ceo.get('/finance/accrual-summary?monthFrom=2028-01-15').expect(400);
  });

  it('доступ: исполнитель не видит экономику проекта; сводка — только своя', async () => {
    await performer.get('/finance/project-economics').expect(403);
    await performer.get(`/finance/project-economics/${periodId}`).expect(403);
    const own = dataOf<Page<{ kind: string; amountKzt: string }>>(
      await performer
        .get(`/finance/accrual-summary?monthFrom=${MONTH}&monthTo=${MONTH}`)
        .expect(200),
    ).items;
    expect(own.map((row) => [row.kind, row.amountKzt]).sort()).toEqual([
      ['PROJECT_RATE', '100000.00'],
      ['SALARY', '600000.00'],
    ]);
  });
});
