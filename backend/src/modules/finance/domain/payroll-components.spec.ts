import {
  type AssignmentPay,
  type PayrollTerm,
  assignmentComponents,
  commissionComponent,
  overallReadiness,
  salaryComponent,
} from './payroll-components';

const term = (fields: Partial<PayrollTerm> = {}): PayrollTerm => ({
  id: 'term',
  scheme: 'PER_PROJECT',
  currency: 'KZT',
  fixedAmount: null,
  perProjectAmount: '80000.00',
  unitRate: null,
  workUnitId: null,
  tierBasis: 'VOLUME',
  tiers: [],
  rateBasis: 'CONTRACT_PERIOD',
  payPercentSource: 'NOT_APPLIED',
  overLimitRule: null,
  commissionPercent: null,
  commissionBase: null,
  commissionEvent: null,
  commissionOnProlongation: null,
  ...fields,
});
const piece = (fields: Partial<PayrollTerm> = {}) =>
  term({
    scheme: 'PER_UNIT',
    perProjectAmount: null,
    rateBasis: null,
    payPercentSource: null,
    workUnitId: 'reel',
    unitRate: '1500.00',
    ...fields,
  });
const reels = {
  workUnitId: 'reel',
  contractPlan: '20',
  personalPlan: '12',
  accepted: '9',
};
const components = (fields: Partial<AssignmentPay> = {}) => {
  const [projectRate, perUnit] = assignmentComponents({
    term: term(),
    candidates: 1,
    choice: null,
    volumes: [reels],
    results: [],
    ...fields,
  });
  if (!projectRate || !perUnit) throw new Error('Two components expected');
  return { projectRate, perUnit };
};
const result = (durationSeconds: number | null) => ({
  id: 'acceptance',
  acceptedOn: '2026-12-10',
  workUnitId: 'reel',
  volume: '1',
  items: [{ position: 1, durationSeconds }],
});

describe('Готовность составляющих оплаты', () => {
  it('ставка без процента готова, сдельная часть не применяется', () => {
    const { projectRate, perUnit } = components();
    expect(projectRate).toMatchObject({
      readiness: 'READY',
      gaps: [],
      sourceId: 'term',
      amount: '80000.00',
      payPercent: { readiness: 'NOT_APPLICABLE' },
    });
    expect(perUnit).toEqual({
      component: 'PER_UNIT',
      readiness: 'NOT_APPLICABLE',
      gaps: [],
      sourceId: null,
      amount: null,
      payPercent: null,
    });
  });

  it('не задано, согласованный ноль и «не применяется» — три разных ответа', () => {
    const rate = (perProjectAmount: string | null) => {
      const { projectRate } = components({ term: term({ perProjectAmount }) });
      return [projectRate.readiness, projectRate.amount, projectRate.gaps];
    };
    expect(rate(null)).toEqual([
      'NEEDS_CLARIFICATION',
      null,
      ['RATE_NOT_AGREED'],
    ]);
    expect(rate('0.00')).toEqual(['READY', '0.00', []]);
    const { projectRate } = components({ term: piece() });
    expect(projectRate.readiness).toBe('NOT_APPLICABLE');
  });

  it('называет все пропуски сразу, а не по одному', () => {
    const { projectRate } = components({
      term: term({
        perProjectAmount: null,
        rateBasis: null,
        payPercentSource: null,
      }),
    });
    expect(projectRate.gaps).toEqual([
      'RATE_NOT_AGREED',
      'RATE_BASIS_NOT_SET',
      'PAY_PERCENT_SOURCE_NOT_SET',
    ]);
  });

  it('без условий подсказывает, где исправить', () => {
    const gapsFor = (candidates: number) =>
      Object.values(components({ term: null, candidates })).map(
        ({ gaps }) => gaps[0],
      );
    expect(gapsFor(0)).toEqual(['RATE_NOT_AGREED', 'RATE_NOT_AGREED']);
    expect(gapsFor(1)).toEqual(['TERM_NOT_SELECTED', 'TERM_NOT_SELECTED']);
    expect(gapsFor(2)).toEqual(['TERM_AMBIGUOUS', 'TERM_AMBIGUOUS']);
  });

  it('тариф проверяется по принятым роликам: вне диапазона и без длительности', () => {
    const tiers = [
      {
        fromVolume: '0',
        toVolume: '30',
        fromInclusive: true,
        toInclusive: true,
        rate: '1000.00',
      },
    ];
    const gapsOf = (durationSeconds: number | null) =>
      components({
        term: piece({ unitRate: null, tierBasis: 'ITEM_DURATION', tiers }),
        results: [result(30), result(durationSeconds)],
      }).perUnit.gaps;
    expect(gapsOf(15)).toEqual([]);
    expect(gapsOf(31)).toEqual(['TIER_MISSING']);
    expect(gapsOf(null)).toEqual(['DURATION_MISSING']);
  });

  it('план в другой единице виден до первой приёмки', () => {
    const { perUnit } = components({ term: piece({ workUnitId: 'shoot' }) });
    expect(perUnit.gaps).toEqual(['UNIT_MISMATCH']);
  });

  it('оклад: нет условия — не применяется, нет суммы — требует уточнения', () => {
    expect(salaryComponent(null).readiness).toBe('NOT_APPLICABLE');
    expect(salaryComponent(term({ scheme: 'FIXED' }))).toMatchObject({
      readiness: 'NEEDS_CLARIFICATION',
      gaps: ['RATE_NOT_AGREED'],
    });
  });

  it('комиссия без базы, события и правила продления не готова', () => {
    const commission = term({ scheme: 'COMMISSION', commissionPercent: '5' });
    expect(commissionComponent([commission]).gaps).toEqual([
      'COMMISSION_BASE_NOT_SET',
      'COMMISSION_EVENT_NOT_SET',
      'COMMISSION_PROLONGATION_NOT_SET',
    ]);
    expect(commissionComponent([commission, commission]).gaps).toEqual([
      'TERM_AMBIGUOUS',
    ]);
    expect(commissionComponent([]).readiness).toBe('NOT_APPLICABLE');
  });

  it('общая пометка: пропуск важнее готовности', () => {
    const ready = salaryComponent(term({ fixedAmount: '1.00' }));
    const none = salaryComponent(null);
    const gap = salaryComponent(term());
    expect(overallReadiness([ready, gap, none])).toBe('NEEDS_CLARIFICATION');
    expect(overallReadiness([ready, none])).toBe('READY');
    expect(overallReadiness([none])).toBe('NOT_APPLICABLE');
  });
});
