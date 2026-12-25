import { randomUUID } from 'node:crypto';
import { INITIAL_PAYROLL_RULES } from '../../src/modules/finance/domain/payroll-rules';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import {
  DECEMBER,
  type PayrollStand,
  payrollStand,
} from '../support/production-payroll';
import { Role } from '../support/roles';
import { salesActor } from '../support/sales';

const PATH = '/finance/production-payroll';
interface Adjustment {
  id: string;
  version: number;
  status: string;
  amount: string;
}
type Actor = Awaited<ReturnType<PayrollStand['person']>>;

/** Суммы и факты, которые вносит человек: поправки, комиссия, неполный оклад (ТЗ 3.2 §3–6). */
describe('Поправки и факты расчёта Production (e2e)', () => {
  let t: TestApp;
  let s: PayrollStand;
  let adjuster: ApiClient;
  let clock: SettableClock;
  beforeAll(async () => {
    clock = new SettableClock(new Date('2026-12-01T05:00:00Z'));
    t = await createTestApp({ clock });
    s = await payrollStand(t);
    adjuster = await s.adjuster();
  });
  afterAll(async () => {
    await t.close();
  });

  const adjust = (
    { employee }: Actor,
    overrides: object = {},
    api = adjuster,
  ) =>
    api.post(`${PATH}/adjustments`, {
      directionId: s.directionId,
      month: DECEMBER,
      employeeId: employee.id,
      accrualId: null,
      amount: '-5000',
      reason: 'Согласовано с руководителем',
      idempotencyKey: randomUUID(),
      ...overrides,
    });
  const summary = async (worker: Actor) =>
    (await s.lines((await s.calculate()).id, worker)).map(
      ({ kind, state, amount, gaps }) => ({ kind, state, amount, gaps }),
    );
  /** Подрядчик со ставкой 45 000 ₸ за проект и его строка в реестре. */
  const contractor = async () => {
    const project = await s.project();
    const worker = await s.person();
    await s.term(worker, {
      scheme: 'PER_PROJECT',
      perProjectAmount: '45000.00',
    });
    await s.join(project, worker);
    const [line] = await s.lines((await s.calculate()).id, worker);
    if (!line?.accrualId) throw new Error('No accrual');
    return { project, worker, accrualId: line.accrualId };
  };

  describe('Поправки', () => {
    it('45 000 − 5 000: поправка к черновику — отдельная строка, повтор её не удваивает', async () => {
      const { worker, accrualId } = await contractor();
      const idempotencyKey = randomUUID();
      const created = dataOf<Adjustment>(
        await adjust(worker, { accrualId, idempotencyKey }).expect(201),
      );
      expect(created).toMatchObject({ status: 'DRAFT', amount: '-5000.00' });
      expect(
        dataOf<Adjustment>(
          await adjust(worker, { accrualId, idempotencyKey }).expect(201),
        ).id,
      ).toBe(created.id);
      const calculated = { state: 'CALCULATED', gaps: [] };
      expect(await summary(worker)).toEqual([
        { ...calculated, kind: 'ADJUSTMENT', amount: '-5000.00' },
        { ...calculated, kind: 'PROJECT_RATE', amount: '45000.00' },
      ]);

      // Снятая поправка уходит из расчёта, но остаётся в реестре
      const cancelled = dataOf<Adjustment>(
        await adjuster
          .post(`${PATH}/adjustments/${created.id}/cancel`, {
            version: created.version,
            reason: 'Внесли по ошибке',
          })
          .expect(200),
      );
      expect(cancelled.status).toBe('CANCELLED');
      expect(await summary(worker)).toEqual([
        { ...calculated, kind: 'PROJECT_RATE', amount: '45000.00' },
      ]);
      await adjuster
        .post(`${PATH}/adjustments/${created.id}/cancel`, {
          version: cancelled.version,
          reason: 'Ещё раз',
        })
        .expect(409);
    });

    it('общая поправка — без начисления; чужой человек недоступен', async () => {
      const member = await s.person();
      await adjust(member, { amount: '7500.50' }).expect(201);
      expect(await summary(member)).toEqual([
        {
          kind: 'ADJUSTMENT',
          state: 'CALCULATED',
          amount: '7500.50',
          gaps: [],
        },
      ]);
      await t.prisma.employeeDirection.updateMany({
        where: { employeeId: member.employee.id },
        data: { directionId: t.directions.ADWAVE },
      });
      // Поправка этого месяца ещё в расчёте, поэтому направление человека прежнее
      const stranger = await s.person();
      await t.prisma.employeeDirection.updateMany({
        where: { employeeId: stranger.employee.id },
        data: { directionId: t.directions.ADWAVE },
      });
      const response = await adjust(stranger);
      expect(response.status).toBe(422);
      expect(errorOf(response).code).toBe('PAYROLL_RECIPIENT_UNAVAILABLE');
    });

    it('исходную строку сняли — поправка ждёт решения', async () => {
      const { project, worker, accrualId } = await contractor();
      await adjust(worker, { accrualId }).expect(201);
      await s.movePeriod(project, '2027-02-01', '2027-02-28');
      expect(await summary(worker)).toEqual([
        {
          kind: 'ADJUSTMENT',
          state: 'NEEDS_CLARIFICATION',
          amount: null,
          gaps: ['ADJUSTMENT_SOURCE_LOST'],
        },
      ]);
    });

    it('отказы: ноль, чужое начисление, закрытый месяц, роль без права', async () => {
      const { worker, accrualId } = await contractor();
      const other = await s.person();
      await adjust(worker, { amount: '0', accrualId }).expect(422);
      await adjust(other, { accrualId }).expect(404);
      await adjust(worker, { reason: ' ' }).expect(400);
      await adjust(worker, { directionId: t.directions.ADWAVE }).expect(422);
      await adjust(worker, {}, s.financier.api).expect(403);
      const where = { month: new Date('2026-11-01') };
      await t.prisma.accrualPeriod.create({ data: where });
      await t.prisma.accrualPeriod.update({
        where,
        data: {
          status: 'CONFIRMED',
          confirmedAt: new Date(),
          confirmedById: s.financier.user.id,
        },
      });
      const closed = await adjust(worker, { month: '2026-11-01' });
      expect(errorOf(closed).code).toBe('ACCRUAL_PERIOD_CLOSED');
    });
  });

  describe('Комиссия менеджера сделки', () => {
    const facts = (periodId: string, body: object, api = s.financier.api) =>
      api.put(`${PATH}/commissions/${periodId}`, {
        expectedVersion: null,
        clientPaidOn: DECEMBER,
        baseAmount: '400000.00',
        reason: 'Платёжное поручение',
        ...body,
      });
    const deal = async () => {
      const manager = await s.person();
      await s.term(manager, {
        scheme: 'COMMISSION',
        commissionPercent: '5',
        commissionBase: 'CONFIRMED_AMOUNT',
        commissionEvent: 'CLIENT_PAID',
        commissionOnProlongation: false,
      });
      const project = await s.project({}, { managerId: manager.user.id });
      return { manager, periodId: project.period.id };
    };

    it('до оплаты — «Ожидает события», после — 400 000 × 5 % = 20 000 один раз', async () => {
      const { manager, periodId } = await deal();
      const line = { kind: 'COMMISSION', gaps: [] };
      expect(await summary(manager)).toEqual([
        { ...line, state: 'AWAITING_EVENT', amount: null },
      ]);
      expect(
        dataOf<object>(await facts(periodId, {}).expect(200)),
      ).toMatchObject({
        contractAmount: expect.any(String) as string,
        current: { versionNo: 1, baseAmount: '400000.00' },
      });
      const paid = [{ ...line, state: 'CALCULATED', amount: '20000.00' }];
      expect(await summary(manager)).toEqual(paid);
      expect(await summary(manager)).toEqual(paid);
      expect(
        await t.prisma.accrual.count({
          where: { employeeId: manager.employee.id },
        }),
      ).toBe(1);
    });

    it('оплата есть, база нет — причина; устаревшая версия и будущая дата — отказ', async () => {
      const { manager, periodId } = await deal();
      await facts(periodId, { baseAmount: null }).expect(200);
      expect(await summary(manager)).toEqual([
        {
          kind: 'COMMISSION',
          state: 'NEEDS_CLARIFICATION',
          amount: null,
          gaps: ['COMMISSION_BASE_NOT_CONFIRMED'],
        },
      ]);
      expect(errorOf(await facts(periodId, {})).code).toBe(
        'CONCURRENT_MODIFICATION',
      );
      expect(
        errorOf(
          await facts(periodId, {
            expectedVersion: 1,
            clientPaidOn: '2026-12-02',
          }),
        ).code,
      ).toBe('COMMISSION_PAID_IN_FUTURE');
      await facts(periodId, {}, manager.api).expect(403);
      await facts(randomUUID(), {}).expect(404);
    });
  });

  describe('Оклад за неполный месяц', () => {
    it('правило «вносит финансист»: причина, сумма и отмена суммы', async () => {
      const ceo = (await salesActor(t, [Role.CEO])).api;
      const draft = dataOf<{ id: string; version: number }>(
        await ceo
          .post('/finance/payroll-rules', {
            directionId: s.directionId,
            effectiveMonth: DECEMBER,
            rules: { ...INITIAL_PAYROLL_RULES, salaryHireMonth: 'MANUAL' },
            reason: 'Приказ',
            idempotencyKey: randomUUID(),
          })
          .expect(201),
      );
      await ceo
        .post(`/finance/payroll-rules/${draft.id}/publish`, {
          version: draft.version,
          reason: 'Приказ',
          idempotencyKey: randomUUID(),
        })
        .expect(200);
      const newcomer = await s.person();
      await s.term(newcomer, {
        scheme: 'FIXED',
        fixedAmount: '300000.00',
        validFrom: '2026-12-16',
      });
      const enter = (body: object) =>
        s.financier.api.put(
          `${PATH}/salaries/${newcomer.employee.id}/${DECEMBER}`,
          { reason: 'Приказ о приёме', ...body },
        );
      const missing = [
        {
          kind: 'SALARY',
          state: 'NEEDS_CLARIFICATION',
          amount: null,
          gaps: ['SALARY_PARTIAL_MONTH'],
        },
      ];
      expect(await summary(newcomer)).toEqual(missing);
      await enter({ expectedVersion: null, amount: '150000.00' }).expect(200);
      expect(await summary(newcomer)).toEqual([
        {
          kind: 'SALARY',
          state: 'CALCULATED',
          amount: '150000.00',
          gaps: [],
        },
      ]);
      await enter({ expectedVersion: null, amount: '1' }).expect(409);
      await enter({ expectedVersion: 1, amount: null }).expect(200);
      expect(await summary(newcomer)).toEqual(missing);
      await newcomer.api
        .get(`${PATH}/salaries/${newcomer.employee.id}/${DECEMBER}`)
        .expect(403);
    });
  });
});
