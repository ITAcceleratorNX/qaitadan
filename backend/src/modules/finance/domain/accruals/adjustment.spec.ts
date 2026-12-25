import { adjustment, type AdjustedSource } from './adjustment';

const approved: AdjustedSource = {
  id: 'a1',
  kind: 'PROJECT_RATE',
  status: 'APPROVED',
  accrualMonth: '2026-12-01',
  amount: '70000.00',
  currency: 'KZT',
  fxRate: null,
  adjusted: '0',
  adjustments: 0,
};

describe('Корректировка начисления', () => {
  it('дельта к утверждённой строке: ключ с номером, итог основания', () => {
    expect(adjustment(approved, '-20000')).toEqual({
      idempotencyKey: 'adjust:a1:1',
      amount: '-20000.00',
      amountKzt: '-20000.00',
      total: '50000.00',
    });
    expect(
      adjustment({ ...approved, adjusted: '-20000', adjustments: 1 }, '5000.5'),
    ).toMatchObject({ idempotencyKey: 'adjust:a1:2', total: '55000.50' });
  });

  it('валютная строка пересчитывается по курсу исходной строки', () => {
    expect(
      adjustment(
        {
          ...approved,
          amount: '100.00',
          currency: 'USD',
          fxRate: '500.123456',
        },
        '10',
      ),
    ).toMatchObject({ amount: '10.00', amountKzt: '5001.23' });
  });

  it('черновик, корректировка корректировки, ноль и отрицательный итог — отказ', () => {
    expect(adjustment({ ...approved, status: 'DRAFT' }, '1')).toBe(
      'ACCRUAL_NOT_APPROVED',
    );
    expect(adjustment({ ...approved, kind: 'ADJUSTMENT' }, '1')).toBe(
      'ACCRUAL_ADJUSTMENT_INVALID',
    );
    expect(adjustment(approved, '0.00')).toBe('ACCRUAL_ADJUSTMENT_INVALID');
    expect(adjustment(approved, '-70000.01')).toBe(
      'ACCRUAL_ADJUSTMENT_INVALID',
    );
    expect(adjustment(approved, '-70000')).toMatchObject({ total: '0.00' });
  });

  it('черновик своего месяца в расчёте Production: итог может быть отрицательным', () => {
    const draft = { ...approved, status: 'DRAFT' };
    expect(
      adjustment(draft, '-70000.01', { draftsOf: '2026-12-01' }),
    ).toMatchObject({ amount: '-70000.01', total: '-0.01' });
    expect(adjustment(draft, '1', { draftsOf: '2027-01-01' })).toBe(
      'ACCRUAL_NOT_APPROVED',
    );
    // Сумма ещё не известна: поправлять нечего
    expect(
      adjustment({ ...draft, amount: null }, '1', { draftsOf: '2026-12-01' }),
    ).toBe('ACCRUAL_NOT_APPROVED');
  });
});
