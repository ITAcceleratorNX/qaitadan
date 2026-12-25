import type { BreakdownDetails } from '../accruals/accrual-line';
import {
  type ApprovedLine,
  type CarryoverPlan,
  type CheckedLine,
  type DiscrepancyInput,
  discrepancySummary,
  statementDiscrepancies,
} from '.';

const NOVEMBER = '2026-11-01';
const DECEMBER = '2026-12-01';
const KEY = 'project:a1:period:2026-11-13:2026-11';
const NEXT = 'project:a1:period:2026-11-13:2026-12';

const approved = (fields: Partial<ApprovedLine> = {}): ApprovedLine => ({
  key: KEY,
  kind: 'PROJECT_RATE',
  section: 'CURRENT',
  employeeId: 'e1',
  projectId: 'p1',
  projectPeriodId: 'period',
  assignmentId: 'a1',
  accrualId: 'accrual',
  workMonth: NOVEMBER,
  amount: '54000.00',
  ...fields,
});
/** Новый расчёт: сумма этого месяца и, для ставки за период, следующего. */
const now = (
  amount: string | null,
  next?: string,
  fields: Partial<CheckedLine> = {},
): CheckedLine => {
  const { amount: before, ...line } = approved();
  const details: BreakdownDetails = {
    formula: 'rate',
    paymentTermId: 'rate',
    months: [
      { month: NOVEMBER, amount },
      ...(next ? [{ month: DECEMBER, amount: next }] : []),
    ],
    divergence: { reason: 'AMOUNT_CHANGED', gaps: [] },
  };
  return {
    ...line,
    state: 'CALCULATED',
    paymentTermId: 'rate',
    gaps: [],
    isPartner: false,
    salaryDirectionId: null,
    amount: before,
    diverges: amount !== before,
    calculatedAmount: amount,
    details,
    ...fields,
  };
};
const carried = (fields: Partial<CarryoverPlan> = {}): CarryoverPlan => ({
  key: NEXT,
  kind: 'PROJECT_RATE',
  employeeId: 'e1',
  projectId: 'p1',
  projectPeriodId: 'period',
  assignmentId: 'a1',
  targetMonth: DECEMBER,
  amount: '36000.00',
  isAmountFixed: true,
  state: 'RECORDED',
  recordedBy: 'november',
  target: null,
  difference: '0.00',
  ...fields,
});
const found = (input: Partial<DiscrepancyInput>) =>
  statementDiscrepancies({
    statementId: 'november',
    month: NOVEMBER,
    approved: [approved()],
    current: [now('54000.00', '36000.00')],
    carryovers: [carried()],
    received: new Set(),
    corrected: new Map(),
    ...input,
  });
const target = (amount: string | null, corrected = '0.00') => ({
  statementId: 'december',
  status: 'APPROVED' as const,
  amount,
  accrualId: 'next',
  corrected,
});

describe('Расхождения утверждённой ведомости (ADR-37 п. 9)', () => {
  it('данные прежние — расхождений нет', () => {
    expect(found({})).toEqual([]);
  });

  it('даты сдвинули, сумма за период прежняя: поправка не нужна', () => {
    expect(found({ current: [now('43200.00', '46800.00')] })).toEqual([]);
    // До закрытия — то же: остаток закрепит это же закрытие
    const upcoming = carried({ state: 'NEW', recordedBy: null });
    expect(
      found({
        current: [now('43200.00', '46800.00')],
        carryovers: [upcoming],
      }),
    ).toEqual([]);
  });

  it('ставку повысили с 90 000 до 100 000: разница за оба месяца, поправка её закрывает', () => {
    const current = [now('60000.00', '40000.00')];
    expect(found({ current })).toEqual([
      expect.objectContaining({
        key: KEY,
        statementId: 'november',
        accrualId: 'accrual',
        reason: 'AMOUNT_CHANGED',
        approved: '90000.00',
        calculated: '100000.00',
        difference: '10000.00',
      }),
    ]);
    expect(found({ current, corrected: new Map([[KEY, '10000.00']]) })).toEqual(
      [],
    );
    // Данные вернули обратно, а поправка осталась
    expect(found({ corrected: new Map([[KEY, '10000.00']]) })).toMatchObject([
      { difference: '-10000.00' },
    ]);
  });

  it('участие закончилось раньше: открытый следующий месяц эту часть не начислит', () => {
    const current = [now('90000.00')];
    expect(found({ current })).toMatchObject([
      { approved: '54000.00', difference: '36000.00' },
    ]);
    // А утверждённый уже заплатил или заплатит поправкой
    expect(
      found({ current, carryovers: [carried({ target: target('36000.00') })] }),
    ).toEqual([]);
  });

  it('сумму с процентом и чужой остаток ведомость не сверяет', () => {
    const current = [now('54000.00', '10000.00')];
    for (const part of [
      carried({ isAmountFixed: false }),
      carried({ recordedBy: 'october' }),
    ])
      expect(found({ current, carryovers: [part] })).toEqual([]);
    expect(
      found({
        approved: [approved({ section: 'INCOMING' })],
        current,
        carryovers: [carried({ state: 'NEW', recordedBy: null })],
      }),
    ).toEqual([]);
  });

  it('основания больше нет, не хватает данных, работа появилась после утверждения', () => {
    const noBasis = now(null, undefined, {
      details: {
        formula: '—',
        paymentTermId: 'rate',
        divergence: { reason: 'NO_BASIS', gaps: [] },
      },
    });
    for (const current of [[], [noBasis]])
      expect(found({ current, carryovers: [] })).toMatchObject([
        { reason: 'NO_BASIS', calculated: '0.00', difference: '-54000.00' },
      ]);

    const unknown = now(null, undefined, {
      details: {
        formula: 'rate',
        paymentTermId: 'rate',
        divergence: { reason: 'AMOUNT_CHANGED', gaps: ['RATE_CONFLICT'] },
      },
    });
    const rows = found({ current: [unknown], carryovers: [] });
    expect(rows).toMatchObject([
      { calculated: null, difference: null, gaps: ['RATE_CONFLICT'] },
    ]);

    const late = now('5000.00', undefined, {
      key: 'acceptance:late:PER_UNIT',
      kind: 'PER_UNIT',
      amount: '0.00',
      details: {
        formula: 'rate',
        paymentTermId: 'rate',
        divergence: { reason: 'MONTH_LOCKED', gaps: [] },
      },
    });
    const all = found({
      approved: [],
      current: [late, unknown],
      carryovers: [],
    });
    expect(all[0]).toMatchObject({
      reason: 'MONTH_LOCKED',
      accrualId: null,
      approved: '0.00',
      difference: '5000.00',
    });
    expect(discrepancySummary(all)).toEqual({
      count: 2,
      unresolvedCount: 1,
      difference: '5000.00',
    });
  });

  it('учтённое другой ведомостью и ожидающее события сюда не входит', () => {
    const line = { key: 'salary:e1:2026-11', kind: 'SALARY' } as const;
    expect(
      found({
        approved: [],
        current: [
          now('1.00', undefined, { ...line, section: 'SEPARATE' }),
          now(null, undefined, {
            state: 'AWAITING_EVENT',
            amount: null,
            diverges: false,
          }),
        ],
      }),
    ).toEqual([]);
  });

  it('следующий месяц утверждён с другим остатком: поправка относится к его ведомости', () => {
    const part = carried({
      state: 'MISMATCH',
      recordedBy: null,
      target: target('30000.00', '1000.00'),
      difference: '5000.00',
    });
    expect(found({ carryovers: [part] })).toEqual([
      expect.objectContaining({
        key: NEXT,
        workMonth: DECEMBER,
        statementId: 'december',
        accrualId: 'next',
        reason: 'CARRYOVER',
        approved: '30000.00',
        calculated: '36000.00',
        corrected: '1000.00',
        difference: '5000.00',
      }),
    ]);
  });

  it('поправку к остатку ведомость не считает лишней, пока исходный месяц не закрыт', () => {
    const input = {
      approved: [approved({ section: 'INCOMING' })],
      carryovers: [],
      corrected: new Map([[KEY, '-4000.00']]),
    };
    expect(found(input)).toEqual([]);
    expect(
      found({
        ...input,
        received: new Set([KEY]),
        current: [now('50000.00')],
      }),
    ).toEqual([]);
  });
});
