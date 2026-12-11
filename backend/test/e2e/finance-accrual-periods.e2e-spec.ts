import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createPaymentTerm } from '../support/factories';
import { createRole, loginWithRole } from '../support/role-settings';
import { projectActor, signedProject } from '../support/projects';

/** Месяц только этого файла: база общая для всех e2e-тестов. */
const MONTH = '2027-03-01';
const MONTH_DATE = new Date(MONTH);
const PERIODS = '/finance/accrual-periods';

interface CalculationItem {
  outcome: string;
  idempotencyKey: string;
  kind: string;
  employeeId: string | null;
  status: string | null;
  amount: string | null;
  blockerCode: string | null;
  storedId: string | null;
}
interface Calculation {
  month: string;
  items: CalculationItem[];
}
interface PeriodView {
  month: string;
  status: string;
  version: number;
  reopenReason: string | null;
  lines: { kind: string; status: string; count: number; amountKzt: string }[];
}

/**
 * ТЗ финансов §5, §7 (ADR-29 D4–D5): оклад 300 000 и две проектные ставки по 70 000 —
 * 440 000 ₸ за месяц; повторный расчёт не создаёт строк; подтверждение — после окончания
 * месяца, без блокеров и с подтверждёнными основаниями ставок.
 */
describe('Финансы: расчётный месяц', () => {
  let t: TestApp;
  let ops: ApiClient;
  let financier: ApiClient;
  let accountant: ApiClient;
  let approver: ApiClient;
  let calculator: ApiClient;
  let main: Awaited<ReturnType<typeof projectActor>>;
  let newcomer: Awaited<ReturnType<typeof projectActor>>;
  let ours: string[];

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2027-04-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    financier = (await salesActor(t, [Role.FINANCIER])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    const admin = (await salesActor(t, [Role.CEO])).api;
    const basis = { resource: 'accruals', level: 'BASIS', scope: 'ALL' };
    const allowed = (resource: string) => ({
      resource,
      level: 'ALLOWED',
      scope: 'ALL',
    });
    // Подтверждение и закрытие по умолчанию никому не выданы (ТЗ финансов §7)
    approver = (
      await loginWithRole(
        t,
        (
          await createRole(admin, {
            grants: [
              basis,
              allowed('accrual_calculation'),
              allowed('accrual_approval'),
              allowed('accrual_period_close'),
            ],
          })
        ).id,
      )
    ).api;
    calculator = (
      await loginWithRole(
        t,
        (
          await createRole(admin, {
            grants: [basis, allowed('accrual_calculation')],
          })
        ).id,
      )
    ).api;

    main = await projectActor(t, Role.PERFORMER);
    newcomer = await projectActor(t, Role.PERFORMER);
    ours = [main.employee.id, newcomer.employee.id];
    await createPaymentTerm(t.prisma, main.employee.id, {
      scheme: 'FIXED_PLUS_PER_PROJECT',
      fixedAmount: '300000.00',
      perProjectAmount: '70000.00',
    });
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    for (const withNewcomer of [true, false]) {
      const { project } = await signedProject(t, ops, accountant, {
        responsibleUserId: owner.user.id,
      });
      // Договорный период и назначения переносятся в месяц этого файла
      await t.prisma.projectPeriod.updateMany({
        where: { projectId: project.id },
        data: {
          startsOn: MONTH_DATE,
          endsOn: new Date('2027-03-31'),
          prolongationDueOn: new Date('2027-03-21'),
        },
      });
      for (const actor of withNewcomer ? [main, newcomer] : [main]) {
        const current = dataOf<{ version: number }>(
          await ops.get(`/projects/${project.id}`).expect(200),
        );
        await ops
          .post(`/projects/${project.id}/assignments`, {
            version: current.version,
            employeeId: actor.employee.id,
            projectRoleId: actor.projectRole.id,
            validFrom: MONTH,
          })
          .expect(201);
      }
    }
  });
  afterAll(async () => {
    await t.close();
  });

  const mine = (calculation: Calculation) =>
    calculation.items.filter(
      (item) => item.employeeId && ours.includes(item.employeeId),
    );
  const period = async () =>
    dataOf<PeriodView>(await approver.get(`${PERIODS}/${MONTH}`).expect(200));

  it('предпросмотр ничего не пишет: оклад 300 000, две ставки по 70 000, ставка без условий — уточнение', async () => {
    const preview = dataOf<Calculation>(
      await calculator.post(`${PERIODS}/${MONTH}/preview`).expect(200),
    );
    const lines = mine(preview);
    expect(
      lines
        .filter((item) => item.employeeId === main.employee.id)
        .map((item) => [item.kind, item.outcome, item.amount])
        .sort(),
    ).toEqual([
      ['PROJECT_RATE', 'NEW', '70000.00'],
      ['PROJECT_RATE', 'NEW', '70000.00'],
      ['SALARY', 'NEW', '300000.00'],
    ]);
    expect(
      lines.find((item) => item.employeeId === newcomer.employee.id),
    ).toMatchObject({
      status: 'NEEDS_REVIEW',
      blockerCode: 'RATE_NOT_AGREED',
      amount: null,
    });
    expect(
      await t.prisma.accrual.count({
        where: { accrualMonth: MONTH_DATE, employeeId: { in: ours } },
      }),
    ).toBe(0);
  });

  it('расчёт создаёт черновики на 440 000; повтор ничего не меняет', async () => {
    await financier.post(`${PERIODS}/${MONTH}/calculate`).expect(200);
    const again = dataOf<Calculation>(
      await financier.post(`${PERIODS}/${MONTH}/calculate`).expect(200),
    );
    expect(new Set(mine(again).map((item) => item.outcome))).toEqual(
      new Set(['UNCHANGED']),
    );
    const rows = await t.prisma.accrual.findMany({
      where: { accrualMonth: MONTH_DATE, employeeId: main.employee.id },
    });
    expect(rows).toHaveLength(3);
    expect(
      rows.reduce((sum, row) => sum + Number(row.amountKzt?.toFixed(2)), 0),
    ).toBe(440000);
    expect(new Set(rows.map((row) => row.status))).toEqual(new Set(['DRAFT']));
  });

  it('подтверждение: не раньше конца месяца, без «Требует уточнения» и без неподтверждённых оснований', async () => {
    const future = '2027-05-01';
    expect(
      errorOf(
        await approver
          .post(`${PERIODS}/${future}/confirm`, { version: 1 })
          .expect(409),
      ).code,
    ).toBe('ACCRUAL_PERIOD_NOT_ENDED');

    // Чужие строки месяца из других файлов в этот сценарий не входят
    await t.prisma.accrual.updateMany({
      where: {
        accrualMonth: MONTH_DATE,
        employeeId: { notIn: ours },
        status: { in: ['DRAFT', 'NEEDS_REVIEW'] },
      },
      data: { status: 'CANCELLED' },
    });
    expect(
      errorOf(
        await approver
          .post(`${PERIODS}/${MONTH}/confirm`, {
            version: (await period()).version,
          })
          .expect(409),
      ).code,
    ).toBe('ACCRUAL_PERIOD_HAS_BLOCKERS');

    // Условия согласованы: строка новичка становится черновиком при пересчёте
    const term = await createPaymentTerm(t.prisma, newcomer.employee.id, {
      scheme: 'PER_PROJECT',
      fixedAmount: null,
      perProjectAmount: '50000.00',
    });
    for (const assignment of await t.prisma.projectAssignment.findMany({
      where: { employeeId: newcomer.employee.id },
    }))
      await ops
        .put(`/project-assignments/${assignment.id}/payment-term`, {
          version: assignment.version,
          paymentTermId: term.id,
          reason: 'Ставка согласована',
        })
        .expect(200);
    const recalculated = mine(
      dataOf<Calculation>(
        await financier.post(`${PERIODS}/${MONTH}/calculate`).expect(200),
      ),
    ).find((item) => item.employeeId === newcomer.employee.id);
    expect(recalculated).toMatchObject({
      outcome: 'CHANGED',
      status: 'DRAFT',
      amount: '50000.00',
    });

    expect(
      errorOf(
        await approver
          .post(`${PERIODS}/${MONTH}/confirm`, {
            version: (await period()).version,
          })
          .expect(409),
      ).code,
    ).toBe('ACCRUAL_BASIS_NOT_CONFIRMED');

    const rates = await t.prisma.accrual.findMany({
      where: {
        accrualMonth: MONTH_DATE,
        kind: 'PROJECT_RATE',
        status: 'DRAFT',
      },
    });
    expect(rates).toHaveLength(3);
    for (const rate of rates)
      await approver
        .post(`/finance/accruals/${rate.id}/confirm-basis`, {
          version: rate.version,
          comment: 'Акт по проекту',
        })
        .expect(200);

    const confirmed = dataOf<PeriodView>(
      await approver
        .post(`${PERIODS}/${MONTH}/confirm`, {
          version: (await period()).version,
        })
        .expect(200),
    );
    expect(confirmed.status).toBe('CONFIRMED');
    expect(
      new Set(
        (
          await t.prisma.accrual.findMany({
            where: { accrualMonth: MONTH_DATE, employeeId: { in: ours } },
          })
        ).map((row) => row.status),
      ),
    ).toEqual(new Set(['APPROVED']));
    expect(
      errorOf(await financier.post(`${PERIODS}/${MONTH}/calculate`).expect(409))
        .code,
    ).toBe('ACCRUAL_PERIOD_CLOSED');
  });

  it('итоги месяца по видам и статусам; старая версия — конфликт', async () => {
    const view = await period();
    expect(view.lines).toContainEqual({
      kind: 'SALARY',
      status: 'APPROVED',
      count: expect.any(Number) as number,
      amountKzt: expect.any(String) as string,
    });
    expect(
      errorOf(
        await approver
          .post(`${PERIODS}/${MONTH}/close`, { version: view.version - 1 })
          .expect(409),
      ).code,
    ).toBe('CONCURRENT_MODIFICATION');
  });

  it('возврат в работу с причиной, повторное подтверждение и закрытие навсегда', async () => {
    const reopened = dataOf<PeriodView>(
      await approver
        .post(`${PERIODS}/${MONTH}/reopen`, {
          version: (await period()).version,
          reason: 'Сверка с бухгалтерией',
        })
        .expect(200),
    );
    expect(reopened).toMatchObject({
      status: 'OPEN',
      reopenReason: 'Сверка с бухгалтерией',
    });
    await approver
      .post(`${PERIODS}/${MONTH}/confirm`, { version: reopened.version })
      .expect(200);
    const closed = dataOf<PeriodView>(
      await approver
        .post(`${PERIODS}/${MONTH}/close`, {
          version: (await period()).version,
        })
        .expect(200),
    );
    expect(closed.status).toBe('CLOSED');
    expect(
      errorOf(
        await approver
          .post(`${PERIODS}/${MONTH}/reopen`, {
            version: closed.version,
            reason: 'Поздно',
          })
          .expect(409),
      ).code,
    ).toBe('ACCRUAL_PERIOD_STATUS_INVALID');
    expect(
      await t.prisma.auditLog.count({
        where: { entityType: 'AccrualPeriod', entityId: MONTH },
      }),
    ).toBe(4);
  });

  it('доступ: бухгалтер видит месяцы, но не считает; роль только с расчётом не подтверждает', async () => {
    await accountant.get(PERIODS).expect(200);
    await accountant.post(`${PERIODS}/${MONTH}/preview`).expect(403);
    await calculator.post(`${PERIODS}/2027-06-01/preview`).expect(200);
    await calculator
      .post(`${PERIODS}/2027-06-01/confirm`, { version: 1 })
      .expect(403);
    await financier
      .post(`${PERIODS}/2027-06-01/close`, { version: 1 })
      .expect(403);
    await financier.post(`${PERIODS}/2027-13-01/preview`).expect(400);
  });
});

/** ТЗ финансов §5, ADR-29 D3: исключения дней и подтверждение месяца. */
describe('Финансы: производственный календарь', () => {
  let t: TestApp;
  let financier: ApiClient;
  let accountant: ApiClient;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2027-04-02T08:00:00Z')),
    });
    financier = (await salesActor(t, [Role.FINANCIER])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });

  interface YearView {
    months: {
      month: string;
      workingDays: number;
      confirmed: { workingDays: number } | null;
    }[];
    exceptions: { day: string; isWorking: boolean; name: string }[];
  }
  const june = async () =>
    dataOf<YearView>(await accountant.get('/finance/calendar/2028').expect(200))
      .months[5];

  it('праздник в будний день уменьшает рабочие дни; подтверждённый месяц не меняется', async () => {
    // Июнь 2028: 22 будних дня
    expect((await june())?.workingDays).toBe(22);
    await financier
      .put('/finance/calendar/days/2028-06-05', { isWorking: false })
      .expect(422);
    await financier
      .put('/finance/calendar/days/2028-06-05', {
        isWorking: false,
        name: 'Тестовый праздник',
      })
      .expect(200);
    await financier
      .put('/finance/calendar/days/2028-06-10', {
        isWorking: true,
        name: 'Рабочая суббота',
      })
      .expect(200);
    await financier
      .put('/finance/calendar/days/2028-06-10', { isWorking: false })
      .expect(200);
    expect((await june())?.workingDays).toBe(21);

    await financier
      .post('/finance/calendar/months/2028-06-01/confirm')
      .expect(200);
    expect((await june())?.confirmed?.workingDays).toBe(21);
    expect(
      errorOf(
        await financier
          .put('/finance/calendar/days/2028-06-12', {
            isWorking: false,
            name: 'Поздно',
          })
          .expect(409),
      ).code,
    ).toBe('CALENDAR_MONTH_CONFIRMED');

    await financier
      .post('/finance/calendar/months/2028-06-01/unconfirm', {
        reason: 'Перенос праздника',
      })
      .expect(200);
    expect((await june())?.confirmed).toBeNull();
  });

  it('бухгалтер календарь только читает', async () => {
    await accountant
      .put('/finance/calendar/days/2028-07-03', {
        isWorking: false,
        name: 'Праздник',
      })
      .expect(403);
    await accountant
      .post('/finance/calendar/months/2028-07-01/confirm')
      .expect(403);
  });
});
