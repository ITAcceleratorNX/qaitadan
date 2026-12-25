import { randomUUID } from 'node:crypto';
import { PayrollRefresher } from '../../src/modules/finance/application/production-payroll/payroll-refresher';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import {
  NOVEMBER,
  STATEMENTS,
  type StatementStand,
  type StatementView,
  statementStand,
} from '../support/payroll-statements';
import { DECEMBER } from '../support/production-payroll';

const JANUARY = '2027-01-01';
type Rate = Awaited<ReturnType<StatementStand['twoMonthRate']>>;

/** ТЗ 3.3 §4 и ADR-37 п. 7, 9: утверждённое не меняется, разницу закрывает поправка. */
describe('Ведомость Production: расхождения и поправки (e2e)', () => {
  let t: TestApp;
  let s: StatementStand;
  let adjuster: ApiClient;
  let fixed: Rate;
  let measured: Rate;
  let worker: Awaited<ReturnType<StatementStand['person']>>;
  let november: StatementView;
  let december: StatementView;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-01T05:00:00Z')),
    });
    s = await statementStand(t);
    adjuster = await s.adjuster();
    await s.confirmCalendar();
    fixed = await s.twoMonthRate();
    measured = await s.twoMonthRate({
      payPercentSource: 'MANUAL',
      overLimitRule: 'ACTUAL',
    });
    await s.setPercent(measured, '100');
    worker = await s.person();
    await s.term(worker, {
      scheme: 'PER_UNIT',
      unitRate: '5000.00',
      workUnitId: s.unit.id,
    });
    await s.join(fixed.project, worker, '12');
    await s.accept(fixed.project, worker, '2');
    november = await s.compose(NOVEMBER);
    await s.move(november.id, 'submit', 'approve');
    // Период удлинили, пока ноябрь не закрыт: декабрь утвердили уже с новой частью
    await s.movePeriod(fixed.project, '2026-11-13', '2026-12-17');
    december = await s.compose();
    await s.move(december.id, 'submit', 'approve');
  });
  afterAll(async () => {
    await t.close();
  });

  const refresh = () => t.app.get(PayrollRefresher, { strict: false }).drain();
  const correct = async (
    id: string,
    body: Record<string, unknown>,
    path = '',
    api = adjuster,
  ) =>
    api.post(`${STATEMENTS}/${id}/corrections${path}`, {
      idempotencyKey: randomUUID(),
      ...(path ? {} : { month: JANUARY, reason: 'Разница за период' }),
      ...body,
    });
  const january = async () =>
    (
      await t.prisma.accrual.findMany({
        where: {
          kind: 'ADJUSTMENT',
          accrualMonth: new Date(JANUARY),
          status: { not: 'CANCELLED' },
        },
        orderBy: { createdAt: 'asc' },
      })
    ).map((row) => ({
      id: row.id,
      employeeId: row.employeeId,
      projectId: row.projectId,
      amount: row.amountKzt?.toFixed(2),
      hasSource: row.adjustsAccrualId !== null,
    }));

  describe('следующий месяц утверждён с другой суммой остатка', () => {
    // 90 000 ₸ на 12 и 13 рабочих дней: в декабре 46 800 ₸, а ноябрь передаёт 36 000 ₸
    const difference = '-10800.00';

    it('закрытие останавливается и называет месяц, статус прежний', async () => {
      const response = await s.decide(november.id, 'close');
      expect(errorOf(response)).toMatchObject({
        code: 'PAYROLL_CARRYOVER_TARGET_LOCKED',
        details: { months: [DECEMBER], count: 1 },
      });
      expect(await s.read<StatementView>(november.id)).toMatchObject({
        status: 'APPROVED',
        discrepancies: { count: 1, unresolvedCount: 0, difference },
      });
      expect(await t.prisma.payrollCarryover.count()).toBe(0);
      expect(await s.discrepancies(november.id, adjuster)).toEqual([
        expect.objectContaining({
          reason: 'CARRYOVER',
          workMonth: DECEMBER,
          approved: '46800.00',
          calculated: '36000.00',
          difference,
          correctionMonth: JANUARY,
          canCorrect: true,
          candidates: [],
        }),
      ]);
    });

    it('сумму поправки задаёт расхождение, месяц — только открытый и более поздний', async () => {
      const [row] = await s.discrepancies(november.id);
      const lineKey = row?.key;
      const codeOf = async (body: object, api?: ApiClient) =>
        errorOf(
          await correct(
            november.id,
            { lineKey, amount: difference, ...body },
            '',
            api,
          ),
        ).code;
      expect(await codeOf({ amount: '-10000.00' })).toBe(
        'PAYROLL_CORRECTION_CHANGED',
      );
      expect(await codeOf({ lineKey: 'project:unknown' })).toBe(
        'PAYROLL_CORRECTION_CHANGED',
      );
      expect(await codeOf({ month: DECEMBER })).toBe(
        'PAYROLL_CORRECTION_MONTH_INVALID',
      );
      expect(await codeOf({}, s.financier.api)).toBe('FORBIDDEN');
      expect(await january()).toEqual([]);
    });

    it('поправка ровно на разницу открывает закрытие; второй раз её не использовать', async () => {
      const [row] = await s.discrepancies(november.id);
      const body = {
        lineKey: row?.key,
        amount: difference,
        idempotencyKey: randomUUID(),
      };
      const first = await correct(november.id, body);
      expect(first.status).toBe(201);
      // Повтор того же запроса возвращает ту же поправку
      expect(dataOf(await correct(november.id, body))).toEqual(dataOf(first));
      expect(await january()).toEqual([
        expect.objectContaining({
          employeeId: fixed.worker.employee.id,
          amount: difference,
          hasSource: true,
        }),
      ]);
      expect(await s.discrepancies(november.id)).toEqual([]);
      expect(await s.discrepancies(december.id)).toEqual([]);

      const closed = await s.move(november.id, 'close');
      expect(closed).toMatchObject({
        status: 'CLOSED',
        totals: november.totals,
      });
      await refresh();
      expect(await s.read<StatementView>(december.id)).toMatchObject({
        status: 'APPROVED',
        revision: december.revision,
        totals: december.totals,
        discrepancies: { count: 0 },
      });
      expect(await s.discrepancies(november.id)).toEqual([]);
    });
  });

  it('процент утверждённого месяца изменили: разницу закрывает уже оформленная поправка', async () => {
    await s.setPercent(measured, '110');
    await refresh();
    const [row] = await s.discrepancies(november.id, adjuster);
    expect(row).toMatchObject({
      reason: 'AMOUNT_CHANGED',
      approved: '54000.00',
      calculated: '59400.00',
      difference: '5400.00',
      candidates: [],
    });
    const source = await t.prisma.accrual.findFirstOrThrow({
      where: {
        employeeId: measured.worker.employee.id,
        accrualMonth: new Date(NOVEMBER),
      },
    });
    const adjustment = async (amount: string) =>
      dataOf<{ id: string }>(
        await adjuster
          .post('/finance/production-payroll/adjustments', {
            directionId: s.directionId,
            month: JANUARY,
            employeeId: measured.worker.employee.id,
            accrualId: source.id,
            amount,
            reason: 'Процент пересмотрен',
            idempotencyKey: randomUUID(),
          })
          .expect(201),
      ).id;
    const [other, exact] = [
      await adjustment('5000.00'),
      await adjustment('5400.00'),
    ];
    const body = { lineKey: row?.key, amount: '5400.00' };
    expect(
      errorOf(
        await correct(
          november.id,
          { ...body, adjustmentId: other },
          '/existing',
        ),
      ).code,
    ).toBe('PAYROLL_CORRECTION_MISMATCH');
    const [offered] = await s.discrepancies(november.id, adjuster);
    expect(offered?.candidates).toEqual([
      expect.objectContaining({ id: exact }),
    ]);
    const linked = await correct(
      november.id,
      { ...body, adjustmentId: exact },
      '/existing',
    );
    expect(linked.status).toBe(201);
    expect(await s.discrepancies(november.id)).toEqual([]);
    // Декабрь посчитан по прежнему проценту: у него своя разница и своя поправка
    expect(await s.discrepancies(december.id)).toMatchObject([
      { approved: '36000.00', difference: '3600.00' },
    ]);
  });

  it('работа принята после утверждения: поправка к проекту, месяц работы сохраняется', async () => {
    await s.accept(fixed.project, worker, '1');
    await refresh();
    const late = (await s.discrepancies(december.id)).find(
      ({ reason }) => reason === 'MONTH_LOCKED',
    );
    expect(late).toMatchObject({ approved: '0.00', difference: '5000.00' });
    const { status } = await correct(december.id, {
      lineKey: late?.key,
      amount: '5000.00',
    });
    expect(status).toBe(201);
    expect((await january()).at(-1)).toMatchObject({
      employeeId: worker.employee.id,
      projectId: fixed.project.id,
      amount: '5000.00',
      hasSource: false,
    });
    const next = await s.compose(JANUARY);
    expect(
      await s.lines(next.id, { employeeId: worker.employee.id }),
    ).toMatchObject([
      { kind: 'ADJUSTMENT', workMonth: DECEMBER, amount: '5000.00' },
    ]);
    expect(
      (await s.discrepancies(december.id)).map(({ reason }) => reason),
    ).toEqual(['AMOUNT_CHANGED']);
  });

  it('снятая поправка расхождение не закрывает', async () => {
    const last = (await january()).at(-1);
    const { version } = await t.prisma.accrual.findUniqueOrThrow({
      where: { id: last?.id },
    });
    await adjuster
      .post(`/finance/production-payroll/adjustments/${last?.id}/cancel`, {
        version,
        reason: 'Ошибка',
      })
      .expect(200);
    expect(
      (await s.discrepancies(december.id)).map(({ reason }) => reason).sort(),
    ).toEqual(['AMOUNT_CHANGED', 'MONTH_LOCKED']);
  });
});
