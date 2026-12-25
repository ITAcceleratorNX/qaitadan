import type { PayrollLine } from '.';
import { carriedLine } from './carried';

const line = {
  key: 'project:a1:period:2026-11-13:2026-12',
  kind: 'PROJECT_RATE',
  state: 'CALCULATED',
  amount: '30000.00',
  gaps: [],
  details: { formula: 'rate', paymentTermId: 'rate' },
  entry: {
    amountKzt: '30000.00',
    fxRate: null,
    fxRateDate: null,
    line: { amount: '30000.00', breakdown: { formula: 'rate', blockers: [] } },
  },
} as unknown as PayrollLine;

describe('Закреплённая часть ставки (ТЗ 3.3 §4)', () => {
  it('сумма прошлого закрытия остаётся, новая видна в пояснении', () => {
    const carryover = { amount: '36000.00', calculatedAmount: '30000.00' };
    const result = carriedLine(line, '36000.00');
    expect(result).toMatchObject({
      amount: '36000.00',
      details: { carryover },
      entry: {
        amountKzt: '36000.00',
        line: { amount: '36000.00', breakdown: { carryover } },
      },
    });
  });

  it('та же сумма, обычная строка и пропуск данных не меняются', () => {
    expect(carriedLine(line, '30000.00')).toBe(line);
    expect(carriedLine(line, undefined)).toBe(line);
    const gap: PayrollLine = {
      ...line,
      state: 'NEEDS_CLARIFICATION',
      amount: null,
    };
    expect(carriedLine(gap, '36000.00')).toBe(gap);
  });
});
