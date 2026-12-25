import { randomUUID } from 'node:crypto';
import { PayrollRefresher } from '../../src/modules/finance/application/production-payroll/payroll-refresher';
import { CarryoverStore } from '../../src/modules/finance/application/payroll-statement/carryover-store';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { dataOf, errorOf } from '../support/http';
import {
  NOVEMBER,
  type StatementStand,
  type StatementView,
  statementStand,
} from '../support/payroll-statements';
import { DECEMBER } from '../support/production-payroll';

const HALVES = { november: '54000.00', december: '36000.00' };

/** ТЗ 3.3 §4 и §7: 90 000 ₸ за период на два месяца — 54 000 ₸ в ноябре и 36 000 ₸ в декабре. */
describe('Ведомость Production: закрытие месяца (e2e)', () => {
  let t: TestApp;
  let s: StatementStand;
  let project: Awaited<ReturnType<StatementStand['project']>>;
  let worker: Awaited<ReturnType<StatementStand['person']>>;
  let november: StatementView;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-01T05:00:00Z')),
    });
    s = await statementStand(t);
    await s.confirmCalendar();
    ({ project, worker } = await s.twoMonthRate());
    november = await s.compose(NOVEMBER);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    await t.close();
  });

  const own = async (id: string) =>
    (
      await s.read<{ items: Record<string, unknown>[] }>(id, '/recipients', {
        employeeId: worker.employee.id,
      })
    ).items[0];
  const paid = async () =>
    (
      await t.prisma.accrual.findMany({
        where: { employeeId: worker.employee.id, status: { not: 'CANCELLED' } },
        orderBy: { accrualMonth: 'asc' },
      })
    ).map(({ amountKzt }) => amountKzt?.toFixed(2));

  it('до закрытия видно, что будет передано; закрыть можно только утверждённую', async () => {
    expect(await own(november.id)).toMatchObject({
      accrued: HALVES.november,
      incoming: '0.00',
      payable: HALVES.november,
      future: HALVES.december,
    });
    expect(await s.remainders(november.id)).toEqual([
      expect.objectContaining({
        state: 'NEW',
        targetMonth: DECEMBER,
        amount: HALVES.december,
        isAmountFixed: true,
        target: null,
        difference: '0.00',
      }),
    ]);
    expect(errorOf(await s.decide(november.id, 'close')).code).toBe(
      'PAYROLL_STATEMENT_TRANSITION',
    );
  });

  it('сбой записи переноса: ведомость остаётся утверждённой, частичных записей нет', async () => {
    const month = async () =>
      dataOf<object>(
        await s.financier.api
          .get(
            `/finance/production-payroll/months/${NOVEMBER}?directionId=${s.directionId}`,
          )
          .expect(200),
      );
    expect(await month()).toMatchObject({
      state: 'CURRENT',
      statementStatus: 'DRAFT',
      isMonthOpen: true,
    });
    await s.move(november.id, 'submit', 'approve');
    // Экран «Начисления» узнаёт, что пересчитывать месяц уже нельзя
    expect(await month()).toMatchObject({
      state: 'LOCKED',
      periodStatus: 'OPEN',
      statementStatus: 'APPROVED',
      isMonthOpen: false,
    });
    const before = await s.events(november.id);
    const store = t.app.get(CarryoverStore, { strict: false });
    const add = store.add.bind(store);
    jest.spyOn(store, 'add').mockImplementationOnce(async (...args) => {
      await add(...args);
      throw new Error('Connection lost');
    });
    expect((await s.decide(november.id, 'close')).status).toBe(500);
    expect((await s.read<StatementView>(november.id)).status).toBe('APPROVED');
    expect(await s.events(november.id)).toEqual(before);
    expect(await t.prisma.payrollCarryover.count()).toBe(0);
  });

  it('два одновременных закрытия: одна операция и один перенос', async () => {
    const { version } = await s.read<StatementView>(november.id);
    const responses = await Promise.all([
      s.decide(november.id, 'close', { version }),
      s.decide(november.id, 'close', { version }),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await s.read<StatementView>(november.id)).toMatchObject({
      status: 'CLOSED',
      allowedActions: [],
      totals: november.totals,
    });
    const closed = (await s.events(november.id)).filter(
      ({ action }) => action === 'CLOSED',
    );
    expect(closed).toEqual([
      expect.objectContaining({
        fromStatus: 'APPROVED',
        reason: 'Перенесено частей — 1, сумма — 36\u00a0000,00 ₸',
      }),
    ]);
    expect(await s.remainders(november.id)).toMatchObject([
      { state: 'RECORDED', amount: HALVES.december },
    ]);
  });

  it('декабрь собирается первым разом: остаток входящий, за два месяца — ровно 90 000 ₸', async () => {
    const december = await s.compose();
    expect(await own(december.id)).toMatchObject({
      accrued: '0.00',
      incoming: HALVES.december,
      payable: HALVES.december,
      future: '0.00',
    });
    const [line] = await s.lines(december.id, {
      employeeId: worker.employee.id,
    });
    expect(line).toMatchObject({
      section: 'INCOMING',
      carryover: { sourceMonth: NOVEMBER, amount: HALVES.december },
    });
    expect(await paid()).toEqual([HALVES.november, HALVES.december]);
  });

  it('повтор закрытия ничего не добавляет', async () => {
    expect(errorOf(await s.decide(november.id, 'close')).code).toBe(
      'PAYROLL_STATEMENT_TRANSITION',
    );
    expect(await t.prisma.payrollCarryover.count()).toBe(1);
    expect(await paid()).toEqual([HALVES.november, HALVES.december]);
  });

  it('повтор запроса с тем же ключом возвращает результат, с другими данными — конфликт', async () => {
    const other = await s.month();
    const idempotencyKey = randomUUID();
    const id = other.statement?.id ?? '';
    const { version } = await s.read<StatementView>(id);
    const send = (body: object = {}) =>
      s.decide(id, 'submit', { version, idempotencyKey, ...body });
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect((await send({ version: version + 1 })).status).toBe(409);
    expect(
      (await s.events(id)).filter(({ action }) => action === 'SUBMITTED'),
    ).toHaveLength(1);
    await s.move(id, 'return');
  });

  it('поздняя доплата 5 000 ₸ со ссылкой на ноябрь: декабрь 41 000 ₸, ноябрь прежний', async () => {
    const source = await t.prisma.accrual.findFirstOrThrow({
      where: {
        employeeId: worker.employee.id,
        accrualMonth: new Date(NOVEMBER),
      },
    });
    const adjuster = await s.adjuster();
    await adjuster
      .post('/finance/production-payroll/adjustments', {
        directionId: s.directionId,
        month: DECEMBER,
        employeeId: worker.employee.id,
        accrualId: source.id,
        amount: '5000.00',
        reason: 'Недоплата за ноябрь',
        idempotencyKey: randomUUID(),
      })
      .expect(201);
    const december = await s.compose();
    expect(await own(december.id)).toMatchObject({
      incoming: HALVES.december,
      payable: '41000.00',
    });
    expect(
      (await s.lines(december.id, { employeeId: worker.employee.id })).find(
        ({ kind }) => kind === 'ADJUSTMENT',
      ),
    ).toMatchObject({ workMonth: NOVEMBER, amount: '5000.00' });
    expect(await own(november.id)).toMatchObject({
      payable: HALVES.november,
    });
    // Доплату решил человек: с расчётом ноябрь по-прежнему сходится
    expect(await s.discrepancies(november.id)).toEqual([]);
  });

  it('даты периода сдвинули после закрытия: закреплённая часть прежняя, новая сумма — в пояснении', async () => {
    await s.movePeriod(project, '2026-11-13', '2026-12-17');
    const run = await s.calculate();
    const line = (await s.runLines(run.id, worker)).find(
      ({ kind }) => kind === 'PROJECT_RATE',
    );
    expect(line).toMatchObject({
      amount: HALVES.december,
      details: { carryover: { amount: HALVES.december } },
    });
    expect(line?.calculatedAmount).toBeNull();
    await t.app.get(PayrollRefresher, { strict: false }).drain();
    expect(await own(november.id)).toMatchObject({
      payable: HALVES.november,
      future: HALVES.december,
    });
    expect(await s.discrepancies(november.id)).toEqual([]);
  });
});
