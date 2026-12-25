import { randomUUID } from 'node:crypto';
import { PayrollRefresher } from '../../src/modules/finance/application/production-payroll/payroll-refresher';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import {
  NOVEMBER,
  type StatementStand,
  type StatementView,
  statementStand,
} from '../support/payroll-statements';

type Rate = Awaited<ReturnType<StatementStand['twoMonthRate']>>;

/** ТЗ 3.3 §4: декабрь уже собран, а ноябрь закрывают после него. */
describe('Ведомость Production: остаток и готовый черновик следующего месяца (e2e)', () => {
  let t: TestApp;
  let s: StatementStand;
  let fixed: Rate;
  let measured: Rate;
  let november: StatementView;
  let december: StatementView;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-01T05:00:00Z')),
    });
    s = await statementStand(t);
    await s.confirmCalendar();
    fixed = await s.twoMonthRate();
    measured = await s.twoMonthRate({
      payPercentSource: 'MANUAL',
      overLimitRule: 'ACTUAL',
    });
    await setPercent('100');
    november = await s.compose(NOVEMBER);
    december = await s.compose();
  });
  afterAll(async () => {
    await t.close();
  });

  const setPercent = async (percent: string) => {
    const { id } = measured.assignment;
    const { version } = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id },
    });
    await s.ops
      .put(`/project-assignments/${id}/pay-percent`, {
        version,
        projectPeriodId: measured.project.period.id,
        source: 'MANUAL',
        percent,
        reason: 'Согласовано',
        idempotencyKey: randomUUID(),
      })
      .expect(200);
  };
  const refresh = () => t.app.get(PayrollRefresher, { strict: false }).drain();
  const lineOf = async (id: string, { worker }: Rate) =>
    (await s.lines(id, { employeeId: worker.employee.id }))[0];

  it('закрытие ноября меняет только признак фиксации: версия и суммы декабря прежние', async () => {
    expect(await s.remainders(november.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          state: 'NEW',
          target: { statementId: december.id, status: 'DRAFT' },
        }),
      ]),
    );
    await s.move(november.id, 'submit', 'approve', 'close');
    await refresh();
    expect(await s.read<StatementView>(december.id)).toMatchObject({
      status: 'DRAFT',
      revision: december.revision,
      version: december.version,
      totals: december.totals,
      isCurrent: true,
    });
    expect(await lineOf(december.id, fixed)).toMatchObject({
      section: 'INCOMING',
      amount: '36000.00',
      carryover: { sourceMonth: NOVEMBER, isAmountFixed: true },
    });
    expect(await s.compose()).toMatchObject({ revision: december.revision });
  });

  it('процент периода изменили: свою часть декабрь считает заново, ноябрь прежний', async () => {
    expect(await lineOf(december.id, measured)).toMatchObject({
      amount: '36000.00',
      carryover: { isAmountFixed: false },
    });
    await setPercent('50');
    await refresh();
    expect(await s.read<StatementView>(december.id)).toMatchObject({
      isCurrent: false,
      update: { changedCount: 1, difference: '-18000.00' },
    });
    const updated = await s.compose();
    expect(updated.revision).toBe(december.revision + 1);
    expect(await lineOf(updated.id, measured)).toMatchObject({
      amount: '18000.00',
    });
    expect((await s.read<StatementView>(november.id)).totals).toEqual(
      november.totals,
    );
  });

  it('проект завершён: переданная часть остаётся в следующем месяце', async () => {
    await t.prisma.project.update({
      where: { id: fixed.project.id },
      data: { status: 'COMPLETED', closedAt: new Date() },
    });
    await t.prisma.projectPeriod.update({
      where: { id: fixed.project.period.id },
      data: { status: 'COMPLETED' },
    });
    await s.compose();
    expect(await lineOf(december.id, fixed)).toMatchObject({
      section: 'INCOMING',
      amount: '36000.00',
      project: { id: fixed.project.id },
    });
  });
});
