import { type Prisma, PrismaClient } from '@prisma/client';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { accrualData, financeFixture } from '../support/finance';

/** ADR-37: ведомости, переносы и связь начислений с ведомостью. */
describe('Ведомости Production: ограничения PostgreSQL', () => {
  const DECEMBER = new Date('2026-12-01');
  const JANUARY = new Date('2027-01-01');
  let database: TestDatabase;
  let db: PrismaClient;
  let f: Awaited<ReturnType<typeof financeFixture>>;
  let runId: string;
  let statementId: string;

  const line = (
    overrides: Partial<Prisma.PayrollStatementLineUncheckedCreateInput> = {},
  ): Prisma.PayrollStatementLineUncheckedCreateInput => ({
    statementId,
    revision: 1,
    lineKey: 'line',
    section: 'CURRENT',
    kind: 'SALARY',
    state: 'CALCULATED',
    employeeId: f.employee.id,
    isPartner: false,
    workMonth: DECEMBER,
    amount: '100000',
    details: {},
    lineHash: 'hash',
    ...overrides,
  });
  const move = (data: Prisma.PayrollStatementUncheckedUpdateInput) =>
    db.payrollStatement.update({ where: { id: statementId }, data });
  const approval = () => ({
    status: 'APPROVED' as const,
    approvedById: f.actorId,
    approvedAt: new Date(),
  });

  beforeAll(async () => {
    database = await createTestDatabase();
    db = new PrismaClient({ datasourceUrl: database.url });
    f = await financeFixture(db);
    const { directionId } = f.project;
    ({ id: runId } = await db.payrollRun.create({
      data: {
        directionId,
        month: DECEMBER,
        versionNo: 1,
        trigger: 'MANUAL',
        formulaVersion: 'test',
        resultHash: 'hash',
        recipientCount: 1,
        issueCount: 0,
        awaitingCount: 0,
        actorId: f.actorId,
      },
    }));
    ({ id: statementId } = await db.payrollStatement.create({
      data: {
        directionId,
        month: DECEMBER,
        versions: {
          create: {
            revision: 1,
            runId,
            contentHash: 'hash',
            totals: {},
            createdById: f.actorId,
          },
        },
      },
    }));
  });
  afterAll(async () => {
    await db.$disconnect();
    await database.drop();
  });

  it('на направление и месяц одна ведомость', async () => {
    await expect(
      db.payrollStatement.create({
        data: { directionId: f.project.directionId, month: DECEMBER },
      }),
    ).rejects.toThrow('Unique constraint');
  });

  it('раздел строки: остаток только у ставки за проект, отдельный учёт — с направлением', async () => {
    await db.payrollStatementLine.create({ data: line() });
    for (const wrong of [
      line({ lineKey: 'a', section: 'FUTURE' }),
      line({ lineKey: 'b', section: 'SEPARATE' }),
      line({
        lineKey: 'c',
        section: 'UNDECIDED',
        projectId: f.project.id,
      }),
      line({ lineKey: 'd', salaryDirectionId: f.project.directionId }),
    ])
      await expect(
        db.payrollStatementLine.create({ data: wrong }),
      ).rejects.toThrow('ck_payroll_statement_lines_section');
    await expect(
      db.payrollStatementLine.create({
        data: line({ lineKey: 'e', amount: null }),
      }),
    ).rejects.toThrow('ck_payroll_statement_lines_state');
  });

  it('у части ставки один перенос, и её ключ называет целевой месяц', async () => {
    const lineKey = 'project:a:p:2026-12-16:2027-01';
    await db.payrollStatementLine.create({
      data: line({
        lineKey,
        section: 'FUTURE',
        kind: 'PROJECT_RATE',
        projectId: f.project.id,
        workMonth: JANUARY,
        amount: '36000',
      }),
    });
    const carryover = {
      statementId,
      revision: 1,
      lineKey,
      sourceMonth: DECEMBER,
      targetMonth: JANUARY,
      amount: '36000',
      isAmountFixed: true,
    };
    await expect(
      db.payrollCarryover.create({
        data: { ...carryover, targetMonth: new Date('2027-02-01') },
      }),
    ).rejects.toThrow('ck_payroll_carryovers_months');
    await db.payrollCarryover.create({ data: carryover });
    await expect(
      db.payrollCarryover.create({ data: carryover }),
    ).rejects.toThrow('Unique constraint');
  });

  it('возврат без причины в историю не записать', async () => {
    await expect(
      db.payrollStatementEvent.create({
        data: {
          statementId,
          revision: 1,
          action: 'RETURNED',
          toStatus: 'DRAFT',
          actorId: f.actorId,
          reason: ' ',
        },
      }),
    ).rejects.toThrow('ck_payroll_statement_events_reason');
  });

  it('утверждается только проверенная ведомость, утверждённую можно только закрыть', async () => {
    await expect(move(approval())).rejects.toThrow(
      'trg_payroll_statements_locked',
    );
    await move({ status: 'ON_REVIEW' });
    await expect(move({ status: 'APPROVED' })).rejects.toThrow(
      'ck_payroll_statements_decisions',
    );

    const salary = await db.accrual.create({
      data: accrualData(f.employee.id, f.actorId),
    });
    await expect(
      db.accrual.update({ where: { id: salary.id }, data: { statementId } }),
    ).rejects.toThrow('ck_accruals_statement');
    // Месяц подтвердили раньше ведомости: к утверждённой строке добавляется только ссылка
    await db.accrual.update({
      where: { id: salary.id },
      data: {
        status: 'APPROVED',
        approvedById: f.actorId,
        approvedAt: new Date(),
      },
    });
    await expect(
      db.accrual.update({
        where: { id: salary.id },
        data: { statementId, amount: '1', amountKzt: '1' },
      }),
    ).rejects.toThrow('trg_accruals_locked');
    await db.accrual.update({
      where: { id: salary.id },
      data: { statementId, version: { increment: 1 } },
    });
    await expect(
      db.accrual.update({
        where: { id: salary.id },
        data: { statementId: null },
      }),
    ).rejects.toThrow('trg_accruals_locked');

    await move(approval());
    await expect(move({ status: 'DRAFT' })).rejects.toThrow(
      'trg_payroll_statements_locked',
    );
    await expect(move({ revision: 2 })).rejects.toThrow(
      'trg_payroll_statements_locked',
    );
  });

  it('поправка проекта за утверждённый месяц не пишется, за открытый — пишется', async () => {
    const adjustment = accrualData(f.employee.id, f.actorId, {
      kind: 'ADJUSTMENT',
      projectId: f.project.id,
      amount: '5000',
      amountKzt: '5000',
      comment: 'Работа принята после утверждения',
      idempotencyKey: 'adjust:late',
    });
    await expect(db.accrual.create({ data: adjustment })).rejects.toThrow(
      'trg_accruals_statement_locked',
    );
    await db.accrualPeriod.create({ data: { month: JANUARY } });
    const { id: accrualId } = await db.accrual.create({
      data: { ...adjustment, accrualMonth: JANUARY },
    });
    const correction = {
      statementId,
      lineKey: 'line',
      accrualId,
      amount: '5000',
      createdById: f.actorId,
    };
    await db.payrollStatementCorrection.create({ data: correction });
    await expect(
      db.payrollStatementCorrection.create({ data: correction }),
    ).rejects.toThrow('Unique constraint');
  });

  it('закрытую ведомость не изменить', async () => {
    await move({
      status: 'CLOSED',
      closedById: f.actorId,
      closedAt: new Date(),
    });
    await expect(move({ version: { increment: 1 } })).rejects.toThrow(
      'trg_payroll_statements_locked',
    );
  });
});
