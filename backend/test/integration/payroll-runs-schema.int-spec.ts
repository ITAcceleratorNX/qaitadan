import { type Prisma, PrismaClient } from '@prisma/client';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { accrualData, financeFixture } from '../support/finance';

/** ADR-36: версии расчёта, строки запуска, поправки и подтверждённые суммы. */
describe('Запуски расчёта Production: ограничения PostgreSQL', () => {
  const MONTH = new Date('2026-12-01');
  let database: TestDatabase;
  let db: PrismaClient;
  let f: Awaited<ReturnType<typeof financeFixture>>;
  let run: Prisma.PayrollRunUncheckedCreateInput;

  beforeAll(async () => {
    database = await createTestDatabase();
    db = new PrismaClient({ datasourceUrl: database.url });
    f = await financeFixture(db);
    run = {
      directionId: f.project.directionId,
      month: MONTH,
      versionNo: 1,
      trigger: 'MANUAL',
      formulaVersion: 'test',
      resultHash: 'hash',
      recipientCount: 1,
      issueCount: 0,
      awaitingCount: 0,
      actorId: f.actorId,
    };
  });
  afterAll(async () => {
    await db.$disconnect();
    await database.drop();
  });

  it('у месяца направления одна действующая версия; прежняя хранит время замены', async () => {
    const first = await db.payrollRun.create({ data: run });
    await expect(
      db.payrollRun.create({ data: { ...run, versionNo: 2 } }),
    ).rejects.toThrow();
    await expect(
      db.payrollRun.update({
        where: { id: first.id },
        data: { status: 'SUPERSEDED' },
      }),
    ).rejects.toThrow('ck_payroll_runs_superseded');
    await db.payrollRun.update({
      where: { id: first.id },
      data: { status: 'SUPERSEDED', supersededAt: new Date() },
    });
    await db.payrollRun.create({ data: { ...run, versionNo: 2 } });
    await expect(
      db.payrollRun.create({
        data: { ...run, month: new Date('2026-12-02'), versionNo: 1 },
      }),
    ).rejects.toThrow('ck_payroll_runs_month');
  });

  it('строка: сумма только у рассчитанной, причина только у требующей уточнения', async () => {
    const { id } = await db.payrollRun.findFirstOrThrow({
      where: { status: 'ACTIVE' },
    });
    const line: Prisma.PayrollRunLineUncheckedCreateInput = {
      runId: id,
      lineKey: 'line',
      kind: 'SALARY',
      state: 'CALCULATED',
      employeeId: f.employee.id,
      amount: '0',
      details: {},
      lineHash: 'hash',
    };
    const wrong: Partial<Prisma.PayrollRunLineUncheckedCreateInput>[] = [
      { amount: null },
      { gaps: ['RATE_NOT_AGREED'] },
      { state: 'NEEDS_CLARIFICATION', amount: null },
      { state: 'AWAITING_EVENT' },
      { state: 'AWAITING_EVENT', amount: null, isProtected: true },
    ];
    for (const change of wrong)
      await expect(
        db.payrollRunLine.create({ data: { ...line, ...change } }),
      ).rejects.toThrow('ck_payroll_run_lines_state');
    await expect(
      db.payrollRunLine.create({ data: { ...line, diverges: true } }),
    ).rejects.toThrow('ck_payroll_run_lines_divergence');
    await db.payrollRunLine.create({ data: line });
    await db.payrollRunLine.create({
      data: {
        ...line,
        lineKey: 'review',
        state: 'NEEDS_CLARIFICATION',
        amount: null,
        gaps: ['RATE_NOT_AGREED', 'PLAN_IS_ZERO'],
      },
    });
  });

  it('поправка без исходной строки — общая или к проекту, без условий оплаты; к черновику — только в его месяце и с любым итогом', async () => {
    const draft = await db.accrual.create({
      data: accrualData(f.employee.id, f.actorId, {
        amount: '100',
        amountKzt: '100',
      }),
    });
    const adjustment = accrualData(f.employee.id, f.actorId, {
      kind: 'ADJUSTMENT',
      amount: '-150',
      amountKzt: '-150',
    });
    await db.accrual.create({ data: adjustment });
    const toProject = {
      ...adjustment,
      idempotencyKey: 'with-project',
      projectId: f.project.id,
    };
    const { id: paymentTermId } = await db.paymentTerm.findFirstOrThrow({
      where: { employeeId: f.employee.id },
    });
    await expect(
      db.accrual.create({ data: { ...toProject, paymentTermId } }),
    ).rejects.toThrow('ck_accruals_adjustment');
    await db.accrual.create({ data: toProject });
    const linked = {
      ...adjustment,
      idempotencyKey: 'linked',
      adjustsAccrualId: draft.id,
    };
    await db.accrualPeriod.create({ data: { month: new Date('2027-01-01') } });
    await expect(
      db.accrual.create({
        data: { ...linked, accrualMonth: new Date('2027-01-01') },
      }),
    ).rejects.toThrow('ck_accruals_adjustment_source');
    await db.accrual.create({ data: linked });
  });

  it('комиссия за договорный период начисляется получателю один раз', async () => {
    const period = await db.projectPeriod.findFirstOrThrow({
      where: { projectId: f.project.id },
    });
    const commission = accrualData(f.employee.id, f.actorId, {
      kind: 'COMMISSION',
      projectId: f.project.id,
      projectPeriodId: period.id,
      idempotencyKey: 'commission',
    });
    await expect(
      db.accrual.create({ data: { ...commission, projectPeriodId: null } }),
    ).rejects.toThrow('ck_accruals_commission');
    await db.accrual.create({ data: commission });
    await expect(
      db.accrual.create({
        data: { ...commission, idempotencyKey: 'commission-again' },
      }),
    ).rejects.toThrow();
  });
});
