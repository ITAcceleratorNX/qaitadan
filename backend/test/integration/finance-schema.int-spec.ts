import { PrismaClient } from '@prisma/client';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { createEmployee } from '../support/factories';
import { financeFixture, accrualData } from '../support/finance';
describe('Финансовый фундамент: ограничения PostgreSQL', () => {
  let database: TestDatabase;
  let db: PrismaClient;
  let runtime: PrismaClient;
  beforeAll(async () => {
    database = await createTestDatabase();
    db = new PrismaClient({ datasourceUrl: database.url });
    runtime = new PrismaClient({
      datasourceUrl: database.urlFor('app_runtime'),
    });
  });
  afterAll(async () => {
    await runtime.$disconnect();
    await db.$disconnect();
    await database.drop();
  });
  it('не активирует набор с нулевой плановой выручкой', async () => {
    const f = await financeFixture(db);
    await expect(
      db.financialParameterSet.update({
        where: { id: f.parameters.id },
        data: {
          status: 'ACTIVE',
          plannedProjectsCount: 0,
          approvedById: f.actorId,
          approvedAt: new Date(),
        },
      }),
    ).rejects.toThrow();
  });
  it('не переписывает активные параметры и административные строки, включая вставку', async () => {
    const f = await financeFixture(db);
    const item = await db.adminExpenseItem.create({
      data: {
        parameterSetId: f.parameters.id,
        name: 'Администрирование',
        category: 'STAFF',
        monthlyAmount: '1000',
      },
    });
    await db.financialParameterSet.update({
      where: { id: f.parameters.id },
      data: {
        status: 'ACTIVE',
        approvedById: f.actorId,
        approvedAt: new Date(),
      },
    });
    await expect(
      db.financialParameterSet.update({
        where: { id: f.parameters.id },
        data: { taxRate: '0.09' },
      }),
    ).rejects.toThrow();
    await expect(
      db.adminExpenseItem.update({
        where: { id: item.id },
        data: { monthlyAmount: '9' },
      }),
    ).rejects.toThrow();
    await expect(
      db.adminExpenseItem.delete({ where: { id: item.id } }),
    ).rejects.toThrow();
    await expect(
      db.adminExpenseItem.create({
        data: {
          parameterSetId: f.parameters.id,
          name: 'Поздняя строка',
          category: 'STAFF',
          monthlyAmount: '1',
        },
      }),
    ).rejects.toThrow();
    await db.financialParameterSet.update({
      where: { id: f.parameters.id },
      data: { status: 'ARCHIVED', effectiveTo: new Date('2026-12-31') },
    });
    await expect(
      db.financialParameterSet.update({
        where: { id: f.parameters.id },
        data: { status: 'ACTIVE' },
      }),
    ).rejects.toThrow();
  });
  it('не удваивает ключ начисления и оклад месяца даже с другим ключом', async () => {
    const f = await financeFixture(db);
    const data = accrualData(f.employee.id, f.actorId, { kind: 'SALARY' });
    await runtime.accrual.create({ data });
    await expect(runtime.accrual.create({ data })).rejects.toThrow();
    await expect(
      runtime.accrual.create({
        data: { ...data, idempotencyKey: data.idempotencyKey + '-other' },
      }),
    ).rejects.toThrow();
  });
  it.each([
    { kind: 'SALARY' as const, project: true },
    { kind: 'PER_UNIT' as const, project: true },
    { kind: 'PROJECT_RATE' as const, project: false },
  ])('проверяет обязательное основание $kind', async ({ kind, project }) => {
    const f = await financeFixture(db);
    await expect(
      db.accrual.create({
        data: accrualData(f.employee.id, f.actorId, {
          kind,
          ...(project ? { projectId: f.project.id } : {}),
        }),
      }),
    ).rejects.toThrow();
  });
  it('проверяет месяц, валютный курс и точную сумму KZT', async () => {
    const f = await financeFixture(db);
    for (const changes of [
      { accrualMonth: new Date('2026-12-02') },
      { currency: 'USD' },
      { amountKzt: '1' },
      { currency: 'KZT', fxRate: '500', fxRateDate: new Date('2026-12-01') },
    ])
      await expect(
        db.accrual.create({
          data: accrualData(f.employee.id, f.actorId, changes),
        }),
      ).rejects.toThrow();
    const row = await db.accrual.create({
      data: accrualData(f.employee.id, f.actorId, {
        currency: 'USD',
        amount: '1.01',
        fxRate: '500.123456',
        fxRateDate: new Date('2026-12-01'),
        amountKzt: '505.12',
      }),
    });
    expect(row.amountKzt?.toFixed(2)).toBe('505.12');
  });
  it('отклоняет NaN при прямой записи числовых полей', async () => {
    const f = await financeFixture(db);
    await expect(
      db.accrual.create({
        data: accrualData(f.employee.id, f.actorId, {
          amount: 'NaN',
          amountKzt: 'NaN',
        }),
      }),
    ).rejects.toThrow();
  });
  it('основание условий относится к тому же сотруднику и валюте, снимок не меняется после исправления справочника', async () => {
    const f = await financeFixture(db);
    const other = await createEmployee(db);
    await expect(
      db.accrual.create({
        data: accrualData(other.id, f.actorId, {
          paymentTermId: f.paymentTerm.id,
        }),
      }),
    ).rejects.toThrow();
    await expect(
      db.accrual.create({
        data: accrualData(f.employee.id, f.actorId, {
          paymentTermId: f.paymentTerm.id,
          currency: 'USD',
          fxRate: '500',
          fxRateDate: new Date('2026-12-01'),
          amountKzt: '61725',
        }),
      }),
    ).rejects.toThrow();
    const row = await db.accrual.create({
      data: accrualData(f.employee.id, f.actorId, {
        paymentTermId: f.paymentTerm.id,
      }),
    });
    await db.paymentTerm.update({
      where: { id: f.paymentTerm.id },
      data: { fixedAmount: '999999' },
    });
    expect(
      (await db.accrual.findUniqueOrThrow({ where: { id: row.id } }))
        .paymentTermSnapshot,
    ).toEqual(row.paymentTermSnapshot);
    expect(row.paymentTermSnapshot).toMatchObject({
      fixedAmount: '250000.00',
      currency: 'KZT',
    });
  });
  it('утверждённая строка неизменна; исправление — корректировка с тем же основанием, итог не отрицательный', async () => {
    const f = await financeFixture(db);
    const row = await db.accrual.create({
      data: accrualData(f.employee.id, f.actorId, {
        status: 'APPROVED',
        approvedById: f.actorId,
        approvedAt: new Date(),
      }),
    });
    for (const data of [
      { amount: '1', amountKzt: '1' },
      { status: 'CANCELLED' as const },
    ])
      await expect(
        db.accrual.update({ where: { id: row.id }, data }),
      ).rejects.toThrow();
    const adjustment = accrualData(f.employee.id, f.actorId, {
      kind: 'ADJUSTMENT',
      adjustsAccrualId: row.id,
      amount: '-23.45',
      amountKzt: '-23.45',
    });
    for (const data of [
      { ...adjustment, comment: null },
      { ...adjustment, amount: '0', amountKzt: '0' },
      { ...adjustment, amount: '-200', amountKzt: '-200' },
      { ...adjustment, projectId: f.project.id },
    ])
      await expect(db.accrual.create({ data })).rejects.toThrow();
    await db.accrual.create({ data: adjustment });
    await db.accrual.create({
      data: { ...adjustment, idempotencyKey: 'second-adjustment' },
    });
    await expect(
      db.accrual.create({
        data: {
          ...adjustment,
          idempotencyKey: 'third-adjustment',
          amount: '-100',
          amountKzt: '-100',
        },
      }),
    ).rejects.toThrow();
    await expect(
      db.accrual.delete({ where: { id: row.id } }),
    ).rejects.toThrow();
  });
  it('снимок экономики требует один объект, полный состав ФОТ и не допускает поздних строк', async () => {
    const f = await financeFixture(db);
    const period = await db.projectPeriod.findFirstOrThrow({
      where: { projectId: f.project.id },
    });
    const data = {
      projectPeriodId: period.id,
      parameterSetId: f.parameters.id,
      checkAmount: '1000',
      taxRate: '0.03',
      plannedProjectsCount: 5,
      avgAgencyCheck: '2560000',
      plannedRevenue: '12800000',
      adminExpensesTotal: '0',
      fotTotal: '0',
      taxAmount: '30',
      adminShare: '0',
      margin: '970',
      marginPct: '0.97',
      formulaVersion: 'excel-v1',
      calculatedById: f.actorId,
    };
    await expect(
      db.economicsCalculation.create({
        data: { ...data, projectPeriodId: undefined },
      }),
    ).rejects.toThrow();
    await expect(
      db.economicsCalculation.create({ data: { ...data, lineCount: 1 } }),
    ).rejects.toThrow();
    const saved = await runtime.economicsCalculation.create({ data });
    await expect(
      runtime.economicsCalculation.update({
        where: { id: saved.id },
        data: { margin: '0' },
      }),
    ).rejects.toThrow();
    const role = await db.projectRole.findFirstOrThrow();
    await expect(
      db.economicsFotLine.create({
        data: {
          calculationId: saved.id,
          projectRoleId: role.id,
          participates: false,
          salary: '0',
          plannedProjects: '0',
          ratePerProject: '0',
          fixedShare: '0',
          lineTotal: '0',
        },
      }),
    ).rejects.toThrow();
  });
});
