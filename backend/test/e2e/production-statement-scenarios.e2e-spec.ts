import { type TestApp, createTestApp } from '../support/app';
import {
  adwaveState,
  calculateAdwave,
  workerOfBothDirections,
} from '../support/both-directions';
import { SettableClock } from '../support/clock';
import {
  type PageView,
  type StatementRecipientView,
  type StatementStand,
  type StatementView,
  statementStand,
} from '../support/payroll-statements';
import { DECEMBER } from '../support/production-payroll';

/** ТЗ 3.3 §7: общий оклад и две ставки — от расчёта до закрытия, рядом с AdWave. */
describe('Самопроверка ведомости Production (e2e)', () => {
  let t: TestApp;
  let s: StatementStand;
  let worker: Awaited<ReturnType<typeof workerOfBothDirections>>;
  let adwave: Awaited<ReturnType<typeof adwaveState>>;
  let statement: StatementView;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-01T05:00:00Z')),
    });
    s = await statementStand(t);
    worker = await workerOfBothDirections(t, s);
    await s.term(worker, { scheme: 'FIXED', fixedAmount: '300000.00' });
    await calculateAdwave(s.financier.api);
    adwave = await adwaveState(t, s.financier.api);
    for (const perProjectAmount of ['70000.00', '50000.00']) {
      const { id } = await s.join(await s.project(), worker);
      await s.agree(worker, id, { perProjectAmount });
    }
    await s.ops
      .post(`/employees/${worker.employee.id}/salary-directions`, {
        expectedVersion: null,
        directionId: s.directionId,
        effectiveMonth: DECEMBER,
        reason: 'Основная работа',
      })
      .expect(201);
    statement = await s.compose();
  });
  afterAll(async () => {
    await t.close();
  });

  it('оклад 300 000 ₸ и ставки 70 000 и 50 000 ₸: одна строка сотрудника, 420 000 ₸', async () => {
    const { items } = await s.read<PageView<StatementRecipientView>>(
      statement.id,
      '/recipients',
      { employeeId: worker.employee.id },
    );
    expect(items).toEqual([
      expect.objectContaining({
        salary: '300000.00',
        projectRate: '120000.00',
        payable: '420000.00',
      }),
    ]);
  });

  it('закрытие Production не меняет AdWave, оклад учтён один раз', async () => {
    const closed = await s.move(statement.id, 'submit', 'approve', 'close');
    expect(closed).toMatchObject({
      status: 'CLOSED',
      totals: statement.totals,
    });
    expect(adwave.tables.adwave_payroll_runs).toMatchObject({ rows: 1 });
    expect(await adwaveState(t, s.financier.api)).toEqual(adwave);
    // AdWave пересчитали после закрытия: общий оклад к его строкам не добавился
    await calculateAdwave(s.financier.api, 1);
    expect(
      await t.prisma.accrual.findMany({
        where: {
          employeeId: worker.employee.id,
          kind: 'SALARY',
          status: { not: 'CANCELLED' },
        },
      }),
    ).toEqual([expect.objectContaining({ statementId: statement.id })]);
  });
});
