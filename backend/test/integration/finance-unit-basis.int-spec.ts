import { PrismaClient } from '@prisma/client';
import { createTestDatabase, type TestDatabase } from '../support/database';
import { schemaWorkFixture, submitTask } from '../support/work-schema';
import { accrualData, ensureAccrualPeriod } from '../support/finance';
describe('Начисление за единицу: тариф и приёмка', () => {
  let database: TestDatabase;
  let db: PrismaClient;
  beforeAll(async () => {
    database = await createTestDatabase();
    db = new PrismaClient({ datasourceUrl: database.url });
  });
  afterAll(async () => {
    await db.$disconnect();
    await database.drop();
  });
  async function fixture() {
    const f = await schemaWorkFixture(db);
    await ensureAccrualPeriod(db);
    const task = await db.task.create({
      data: {
        title: 'Метрическая работа',
        projectId: f.project.id,
        projectPeriodId: f.period.id,
        workUnitId: f.unit.id,
        assigneeEmployeeId: f.employee.id,
        assignerUserId: f.author,
        createdById: f.author,
        updatedById: f.author,
      },
    });
    await db.task.update({
      where: { id: task.id },
      data: { status: 'IN_PROGRESS' },
    });
    const submission = await submitTask(db, task, f.author, '1.005');
    const at = new Date();
    const acceptance = await db.$transaction(async (tx) => {
      await tx.task.update({
        where: { id: task.id },
        data: { status: 'ACCEPTED', acceptedAt: at },
      });
      return tx.taskAcceptance.create({
        data: {
          taskId: task.id,
          employeeId: f.employee.id,
          acceptedById: f.author,
          acceptedAt: at,
          acceptedVolume: '1.005',
          submissionId: submission.id,
          workUnitId: f.unit.id,
          projectPeriodId: f.period.id,
        },
      });
    });
    const otherUnit = await db.workUnit.findFirstOrThrow({
      where: { id: { not: f.unit.id } },
    });
    const term = await db.paymentTerm.update({
      where: { id: f.paymentTerm.id },
      data: {
        scheme: 'PER_UNIT',
        fixedAmount: null,
        unitRate: '100.01',
        workUnitId: otherUnit.id,
      },
    });
    const data = accrualData(f.employee.id, f.author, {
      kind: 'PER_UNIT',
      projectId: f.project.id,
      projectPeriodId: f.period.id,
      paymentTermId: term.id,
      taskAcceptanceId: acceptance.id,
    });
    return { ...f, term, data };
  }
  it('не применяет тариф другой единицы к принятому объёму: такая строка только «Требует уточнения»', async () => {
    const f = await fixture();
    await expect(db.accrual.create({ data: f.data })).rejects.toThrow(
      'ck_accruals_acceptance_source',
    );
    const review = await db.accrual.create({
      data: {
        ...f.data,
        status: 'NEEDS_REVIEW',
        blockerCode: 'UNIT_MISMATCH',
        amount: null,
        amountKzt: null,
      },
    });
    await expect(
      db.accrual.update({
        where: { id: review.id },
        data: {
          status: 'DRAFT',
          blockerCode: null,
          amount: '1',
          amountKzt: '1',
        },
      }),
    ).rejects.toThrow('ck_accruals_acceptance_source');
  });
  it('сохраняет согласованную единицу и не удваивает приёмку другим ключом при гонке', async () => {
    const f = await fixture();
    await db.paymentTerm.update({
      where: { id: f.term.id },
      data: { workUnitId: f.unit.id },
    });
    const results = await Promise.allSettled([
      db.accrual.create({ data: f.data }),
      db.accrual.create({
        data: { ...f.data, idempotencyKey: f.data.idempotencyKey + '-other' },
      }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      await db.accrual.count({
        where: { taskAcceptanceId: f.data.taskAcceptanceId, kind: 'PER_UNIT' },
      }),
    ).toBe(1);
  });
  it('у каждого ролика приёмки своя строка, второй раз тот же ролик не начисляется', async () => {
    const f = await fixture();
    await db.paymentTerm.update({
      where: { id: f.term.id },
      data: { workUnitId: f.unit.id },
    });
    const unit = (unitNo: number, key = `unit-${unitNo}`) =>
      db.accrual.create({
        data: {
          ...f.data,
          unitNo,
          idempotencyKey: `${f.data.idempotencyKey}:${key}`,
        },
      });
    await unit(1);
    await unit(2);
    await expect(unit(2, 'again')).rejects.toThrow();
    await expect(unit(0)).rejects.toThrow('ck_accruals_unit_no');
  });
});
