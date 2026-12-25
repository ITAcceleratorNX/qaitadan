import { accrualLine } from './payroll-line';
import { acceptanceId, lineBasis, lineDivergence } from './line-basis';
import { draftLine } from '../accruals/accrual-line';

const head = {
  kind: 'PER_UNIT' as const,
  idempotencyKey: 'acceptance:a1:PER_UNIT:2',
  accrualMonth: '2026-12-01',
  currency: 'USD',
};

describe('Входные значения строки расчёта', () => {
  it('снимок сдельной строки описывает её целиком: тариф, объём, валюта и приёмка', () => {
    const line = accrualLine(
      { employeeId: 'e1', taskAcceptanceId: 'a1' },
      draftLine(head, '20', {
        quantity: '1',
        unitRate: '20',
        breakdown: {
          formula: 'tier(durationSeconds)',
          paymentTermId: 't1',
          acceptedOn: '2026-12-05',
          position: 2,
          durationSeconds: 45,
        },
      }),
      { rate: '500', date: '2026-12-05' },
    );
    expect(line.amount).toBe('10000.00');
    expect(lineBasis(line.kind, line.details)).toMatchObject({
      rate: '20',
      quantity: '1',
      currency: 'USD',
      amountInCurrency: '20.00',
      fxRate: '500',
      fxRateDate: '2026-12-05',
      acceptedOn: '2026-12-05',
      unitNo: 2,
      durationSeconds: 45,
      percent: null,
      commission: null,
    });
    expect(acceptanceId(line.details)).toBe('a1');
  });

  it('процент: измеренный и оплачиваемый — отдельно, решение по назначению — с причиной', () => {
    const percent = {
      readiness: 'READY',
      source: 'MANUAL',
      measured: '125',
      payable: '100',
    };
    const details = {
      formula: 'rate',
      paymentTermId: 't1',
      percent,
      overLimitRule: 'CAP_AT_100',
      percentChoice: { source: 'MANUAL', reason: 'Согласовано' },
    };
    expect(lineBasis('PROJECT_RATE', details).percent).toEqual({
      source: 'MANUAL',
      measured: '125',
      payable: '100',
      overLimitRule: 'CAP_AT_100',
      choiceReason: 'Согласовано',
    });
    expect(
      lineBasis('PROJECT_RATE', {
        ...details,
        percent: {
          readiness: 'NEEDS_CLARIFICATION',
          reason: 'OVER_LIMIT_RULE_NOT_SET',
          source: 'PLAN_COMPLETION',
          measured: '125',
        },
      }).percent,
    ).toMatchObject({ measured: '125', payable: null });
    expect(
      lineBasis('PROJECT_RATE', {
        ...details,
        percent: { readiness: 'NOT_APPLICABLE' },
      }).percent,
    ).toBeNull();
  });

  it('комиссия хранит под именем percent число, а не измерение', () => {
    const basis = lineBasis('COMMISSION', {
      formula: 'base × percent / 100',
      paymentTermId: 't1',
      percent: '5',
      base: 'CONFIRMED_AMOUNT',
      event: 'CLIENT_PAID',
      eventOn: null,
    });
    expect(basis.percent).toBeNull();
    expect(basis.commission).toMatchObject({
      percent: '5',
      baseAmount: null,
      eventOn: null,
      isProlongation: false,
    });
  });

  it('строка без основания: пустые значения и причина расхождения', () => {
    const details = {
      formula: '—',
      paymentTermId: null,
      divergence: { reason: 'NO_BASIS' as const, gaps: [] },
    };
    expect(lineBasis('SALARY', details)).toMatchObject({
      rate: null,
      currency: 'KZT',
      volumes: [],
      salaryParts: [],
      candidateTermIds: [],
    });
    expect(lineDivergence(details)?.reason).toBe('NO_BASIS');
    expect(acceptanceId(details)).toBeNull();
  });
});
