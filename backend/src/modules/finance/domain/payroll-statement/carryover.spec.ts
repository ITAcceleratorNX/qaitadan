import { type CarryoverTarget, carryoverPlan, type FutureLine } from '.';

const line = (percentApplied = false): FutureLine => ({
  key: 'project:a1:period:2026-11-13:2026-12',
  kind: 'PROJECT_RATE',
  employeeId: 'e1',
  projectId: 'p1',
  projectPeriodId: 'period',
  assignmentId: 'a1',
  workMonth: '2026-12-01',
  amount: '36000.00',
  details: { formula: 'rate', paymentTermId: 'rate', percentApplied },
});
const target = (fields: Partial<CarryoverTarget> = {}): CarryoverTarget => ({
  statementId: 'december',
  status: 'APPROVED',
  amount: '36000.00',
  accrualId: 'accrual',
  corrected: '0.00',
  ...fields,
});
const plan = (
  to?: CarryoverTarget,
  options: { percent?: boolean; rule?: 'RECALCULATE' | 'FIX_AT_CLOSE' } = {},
) =>
  carryoverPlan(
    line(options.percent),
    options.rule ?? 'RECALCULATE',
    undefined,
    to,
  );

describe('Перенос остатка при закрытии месяца (ТЗ 3.3 §4)', () => {
  it('ведомости следующего месяца нет или она ещё не утверждена: часть передаётся как есть', () => {
    const expected = {
      state: 'NEW',
      amount: '36000.00',
      isAmountFixed: true,
      difference: '0.00',
    };
    expect(plan()).toMatchObject({ ...expected, target: null });
    for (const status of ['DRAFT', 'ON_REVIEW'] as const)
      expect(plan(target({ status, amount: '30000.00' }))).toMatchObject({
        ...expected,
        target: { statementId: 'december', status },
      });
  });

  it('уже записанный перенос повторно не создаётся и сохраняет свою сумму', () => {
    const recorded = {
      statementId: 'november',
      amount: '35000.00',
      isAmountFixed: true,
    };
    expect(
      carryoverPlan(line(), 'RECALCULATE', recorded, target()),
    ).toMatchObject({
      state: 'RECORDED',
      amount: '35000.00',
      recordedBy: 'november',
    });
  });

  it.each([
    ['учёл ту же сумму', {}, 'COUNTED', '0.00'],
    ['учёл меньше', { amount: '30000.00' }, 'MISMATCH', '6000.00'],
    ['учёл больше', { amount: '40000.00' }, 'MISMATCH', '-4000.00'],
    ['не учёл часть', { amount: null }, 'MISMATCH', '36000.00'],
    [
      'не учёл, поправка на всю сумму оформлена',
      { amount: null, corrected: '36000.00' },
      'COUNTED',
      '0.00',
    ],
    [
      'поправка меньше разницы',
      { amount: '30000.00', corrected: '5000.00' },
      'MISMATCH',
      '1000.00',
    ],
  ] as const)('утверждённый месяц %s', (_name, fields, state, difference) => {
    expect(plan(target(fields))).toMatchObject({ state, difference });
    expect(plan(target({ ...fields, status: 'CLOSED' })).state).toBe(state);
  });

  it('сумму с процентом считает следующий месяц, правило может закрепить её при закрытии', () => {
    const other = target({ amount: '20000.00' });
    expect(plan(undefined, { percent: true }).isAmountFixed).toBe(false);
    expect(plan(other, { percent: true })).toMatchObject({
      state: 'COUNTED',
      isAmountFixed: false,
    });
    // Самой части нет — процент ни при чём
    expect(plan(target({ amount: null }), { percent: true }).state).toBe(
      'MISMATCH',
    );
    expect(plan(other, { percent: true, rule: 'FIX_AT_CLOSE' })).toMatchObject({
      state: 'MISMATCH',
      isAmountFixed: true,
    });
  });
});
