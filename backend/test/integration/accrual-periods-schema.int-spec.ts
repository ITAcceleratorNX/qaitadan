import { PrismaClient } from '@prisma/client';
import { type TestDatabase, createTestDatabase } from '../support/database';
import {
  accrualData,
  ensureAccrualPeriod,
  financeFixture,
} from '../support/finance';

/** ADR-29: расчётный месяц, строки «Требует уточнения», проектная ставка, календарь. */
describe('Начисления по периодам: ограничения PostgreSQL', () => {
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
  let monthNo = 0;
  /** Каждый тест — в своём месяце, чтобы подтверждение одного не мешало другим. */
  async function freshMonth() {
    monthNo += 1;
    const month = `2027-${String(monthNo).padStart(2, '0')}-01`;
    await ensureAccrualPeriod(db, month);
    return new Date(month);
  }
  async function projectRate(
    f: Awaited<ReturnType<typeof financeFixture>>,
    accrualMonth: Date,
  ) {
    const assignment = await db.projectAssignment.findFirstOrThrow({
      where: { projectId: f.project.id, employeeId: f.employee.id },
    });
    const period = await db.projectPeriod.findFirstOrThrow({
      where: { projectId: f.project.id },
    });
    return accrualData(f.employee.id, f.actorId, {
      kind: 'PROJECT_RATE',
      projectId: f.project.id,
      projectPeriodId: period.id,
      segmentFrom: assignment.validFrom,
      assignmentId: assignment.id,
      accrualMonth,
      idempotencyKey: `project:${assignment.id}:${accrualMonth.toISOString().slice(0, 7)}`,
    });
  }

  it('начисление требует расчётного месяца', async () => {
    const f = await financeFixture(db);
    await expect(
      db.accrual.create({
        data: accrualData(f.employee.id, f.actorId, {
          accrualMonth: new Date('2030-01-01'),
        }),
      }),
    ).rejects.toThrow('fk_accruals_period_month');
  });

  it('«Требует уточнения» — без суммы и с блокером; утвердить можно только через черновик', async () => {
    const f = await financeFixture(db);
    const accrualMonth = await freshMonth();
    const review = {
      ...accrualData(f.employee.id, f.actorId, { accrualMonth }),
      status: 'NEEDS_REVIEW' as const,
      amount: null,
      amountKzt: null,
    };
    await expect(db.accrual.create({ data: review })).rejects.toThrow(
      'ck_accruals_review',
    );
    for (const data of [
      { ...review, blockerCode: 'RATE_NOT_AGREED' as const, amount: '1' },
      {
        ...accrualData(f.employee.id, f.actorId, { accrualMonth }),
        blockerCode: 'RATE_NOT_AGREED' as const,
      },
      {
        ...accrualData(f.employee.id, f.actorId, { accrualMonth }),
        amount: null,
      },
    ])
      await expect(db.accrual.create({ data })).rejects.toThrow();
    const row = await db.accrual.create({
      data: { ...review, blockerCode: 'RATE_NOT_AGREED' },
    });
    await expect(
      db.accrual.update({
        where: { id: row.id },
        data: {
          status: 'APPROVED',
          amount: '5',
          amountKzt: '5',
          blockerCode: null,
          approvedById: f.actorId,
          approvedAt: new Date(),
        },
      }),
    ).rejects.toThrow('trg_accruals_locked');
    await db.accrual.update({
      where: { id: row.id },
      data: { status: 'DRAFT', amount: '5', amountKzt: '5', blockerCode: null },
    });
    await db.accrual.update({
      where: { id: row.id },
      data: {
        status: 'APPROVED',
        approvedById: f.actorId,
        approvedAt: new Date(),
      },
    });
  });

  it('проектная ставка: одна на назначение, период, отрезок условий и месяц, утверждается только с подтверждённым основанием', async () => {
    const f = await financeFixture(db);
    const accrualMonth = await freshMonth();
    const data = await projectRate(f, accrualMonth);
    await expect(
      db.accrual.create({ data: { ...data, assignmentId: null } }),
    ).rejects.toThrow('ck_accruals_project_rate');
    const row = await db.accrual.create({ data });
    await expect(
      db.accrual.create({
        data: { ...data, idempotencyKey: `${data.idempotencyKey}:other` },
      }),
    ).rejects.toThrow();
    const approve = {
      status: 'APPROVED' as const,
      approvedById: f.actorId,
      approvedAt: new Date(),
    };
    await expect(
      db.accrual.update({ where: { id: row.id }, data: approve }),
    ).rejects.toThrow('ck_accruals_basis');
    await db.accrual.update({
      where: { id: row.id },
      data: {
        ...approve,
        basisConfirmedById: f.actorId,
        basisConfirmedAt: new Date(),
      },
    });
    await expect(
      db.accrual.create({
        data: {
          ...accrualData(f.employee.id, f.actorId, {
            kind: 'SALARY',
            accrualMonth,
          }),
          assignmentId: data.assignmentId,
        },
      }),
    ).rejects.toThrow();
  });

  it('месяц подтверждается без черновиков, после этого строки не меняются; закрытие окончательное', async () => {
    const f = await financeFixture(db);
    const month = await freshMonth();
    const draft = await runtime.accrual.create({
      data: accrualData(f.employee.id, f.actorId, { accrualMonth: month }),
    });
    const confirm = {
      status: 'CONFIRMED' as const,
      confirmedById: f.actorId,
      confirmedAt: new Date(),
    };
    await expect(
      runtime.accrualPeriod.update({ where: { month }, data: confirm }),
    ).rejects.toThrow('ck_accrual_periods_unapproved');
    await runtime.accrual.update({
      where: { id: draft.id },
      data: {
        status: 'APPROVED',
        approvedById: f.actorId,
        approvedAt: new Date(),
      },
    });
    await runtime.accrualPeriod.update({ where: { month }, data: confirm });
    await expect(
      runtime.accrual.create({
        data: accrualData(f.employee.id, f.actorId, {
          accrualMonth: month,
          kind: 'BONUS',
        }),
      }),
    ).rejects.toThrow('trg_accruals_period_locked');
    await expect(
      runtime.accrualPeriod.update({
        where: { month },
        data: { status: 'OPEN', confirmedById: null, confirmedAt: null },
      }),
    ).rejects.toThrow('trg_accrual_periods_lifecycle');
    await runtime.accrualPeriod.update({
      where: { month },
      data: {
        status: 'OPEN',
        confirmedById: null,
        confirmedAt: null,
        reopenReason: 'Пересчёт по новой приёмке',
      },
    });
    await runtime.accrualPeriod.update({ where: { month }, data: confirm });
    await runtime.accrualPeriod.update({
      where: { month },
      data: { status: 'CLOSED', closedById: f.actorId, closedAt: new Date() },
    });
    for (const data of [
      { status: 'OPEN' as const },
      { reopenReason: 'Нельзя' },
    ])
      await expect(
        runtime.accrualPeriod.update({ where: { month }, data }),
      ).rejects.toThrow('trg_accrual_periods_lifecycle');
    await expect(
      runtime.accrualPeriod.delete({ where: { month } }),
    ).rejects.toThrow();
    await expect(
      runtime.accrualPeriod.create({
        data: { month: new Date('2031-01-01'), ...confirm },
      }),
    ).rejects.toThrow();
  });

  it('корректировка подтверждённой строки закрытого месяца попадает в открытый месяц', async () => {
    const f = await financeFixture(db);
    const closed = await freshMonth();
    const open = await freshMonth();
    const row = await db.accrual.create({
      data: accrualData(f.employee.id, f.actorId, {
        accrualMonth: closed,
        status: 'APPROVED',
        approvedById: f.actorId,
        approvedAt: new Date(),
      }),
    });
    await db.accrualPeriod.update({
      where: { month: closed },
      data: {
        status: 'CONFIRMED',
        confirmedById: f.actorId,
        confirmedAt: new Date(),
      },
    });
    const adjustment = accrualData(f.employee.id, f.actorId, {
      kind: 'ADJUSTMENT',
      adjustsAccrualId: row.id,
      amount: '10',
      amountKzt: '10',
      comment: 'Недоплата по согласованию',
    });
    await expect(
      db.accrual.create({ data: { ...adjustment, accrualMonth: closed } }),
    ).rejects.toThrow('trg_accruals_period_locked');
    await db.accrual.create({ data: { ...adjustment, accrualMonth: open } });
  });

  it('календарь: только исключения, месяц подтверждается с верным числом рабочих дней и потом не меняется', async () => {
    const f = await financeFixture(db);
    // Февраль 2027: 20 будних дней
    const holiday = {
      day: new Date('2027-02-15'),
      isWorking: false,
      name: 'Праздник',
      createdById: f.actorId,
    };
    await expect(
      runtime.workCalendarDay.create({ data: { ...holiday, isWorking: true } }),
    ).rejects.toThrow('ck_work_calendar_days_exception');
    await expect(
      runtime.workCalendarDay.create({
        data: { ...holiday, day: new Date('2027-02-13') },
      }),
    ).rejects.toThrow('ck_work_calendar_days_exception');
    await runtime.workCalendarDay.create({ data: holiday });
    await runtime.workCalendarDay.create({
      data: {
        ...holiday,
        day: new Date('2027-02-20'),
        isWorking: true,
        name: 'Рабочая суббота',
      },
    });
    const month = new Date('2027-02-01');
    await expect(
      runtime.workCalendarMonth.create({
        data: { month, workingDays: 19, confirmedById: f.actorId },
      }),
    ).rejects.toThrow('trg_work_calendar_months_locked');
    await runtime.workCalendarMonth.create({
      data: { month, workingDays: 20, confirmedById: f.actorId },
    });
    await expect(
      runtime.workCalendarDay.delete({ where: { day: holiday.day } }),
    ).rejects.toThrow('trg_work_calendar_days_locked');
    await expect(
      runtime.workCalendarMonth.update({
        where: { month },
        data: { workingDays: 20 },
      }),
    ).rejects.toThrow();
    await runtime.workCalendarMonth.delete({ where: { month } });
    await runtime.workCalendarDay.delete({ where: { day: holiday.day } });
  });

  it('валютная строка без курса — только «Требует уточнения»', async () => {
    const f = await financeFixture(db);
    const accrualMonth = await freshMonth();
    const usd = accrualData(f.employee.id, f.actorId, {
      accrualMonth,
      currency: 'USD',
    });
    await expect(db.accrual.create({ data: usd })).rejects.toThrow(
      'ck_accruals_fx_rate',
    );
    await db.accrual.create({
      data: {
        ...usd,
        status: 'NEEDS_REVIEW',
        blockerCode: 'FX_RATE_MISSING',
        amount: null,
        amountKzt: null,
      },
    });
  });

  it('тариф по длительности — только сдельный, без ставки и единицы диапазона', async () => {
    const f = await financeFixture(db);
    await expect(
      db.paymentTerm.create({
        data: {
          employeeId: f.employee.id,
          scheme: 'FIXED',
          fixedAmount: '1',
          tierBasis: 'ITEM_DURATION',
          validFrom: new Date('2027-01-01'),
        },
      }),
    ).rejects.toThrow('ck_payment_terms_tier_basis');
  });
});
