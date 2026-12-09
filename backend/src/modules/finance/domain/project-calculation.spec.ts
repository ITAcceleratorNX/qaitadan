import {
  calculateProject,
  type ProjectCalculationInput,
  type RateCardTerms,
  type ResourceRequest,
} from './project-calculation';

const card = (
  scheme: RateCardTerms['scheme'],
  baseSalary: string | null,
  plannedProjectsPerPerson: number | null,
  ratePerProject: string | null,
  tiers: RateCardTerms['tiers'] = [],
): readonly RateCardTerms[] => [
  { scheme, baseSalary, plannedProjectsPerPerson, ratePerProject, tiers },
];
// Контрольный пример ТЗ (строки 10–15 Excel): ставки — контрольные данные, не тарифы.
const RATES = new Map<string, readonly RateCardTerms[]>([
  ['ops', card('PER_PROJECT', null, null, '400000')],
  ['target', card('PER_PROJECT', null, null, '100000')],
  ['video', card('FIXED_PLUS_PER_PROJECT', '400000', 10, '0')],
  ['design', card('FIXED', '400000', 10, null)],
  ['editor', card('FIXED_PLUS_PER_PROJECT', '300000', 10, '70000')],
  ['smm', card('FIXED_PLUS_PER_PROJECT', '250000', 4, '60000')],
  ['stories', card('PER_PROJECT', null, null, '90000')],
]);
const one = (projectRoleId: string, participates = true): ResourceRequest => ({
  projectRoleId,
  quantity: 1,
  participates,
});
const PROFILE = {
  taxRate: '0.03',
  plannedProjectsCount: 5,
  avgAgencyCheck: '2560000',
  adminExpensesTotal: '4400000',
};
const golden: ProjectCalculationInput = {
  price: '1800000',
  servicesCount: 1,
  profile: PROFILE,
  resources: [
    one('ops'),
    one('target'),
    one('video'),
    one('design'),
    one('editor'),
    one('smm'),
    one('stories', false),
  ],
  ratesByRole: RATES,
};

describe('Калькулятор проекта', () => {
  it('совпадает с контрольным примером Excel по всем статьям', () => {
    const result = calculateProject(golden);
    expect(result.problems).toEqual([]);
    expect(result.totals).toEqual({
      price: '1800000.00',
      plannedRevenue: '12800000.00',
      fotTotal: '802500.00',
      taxAmount: '54000.00',
      marginBeforeAdmin: '943500.00',
      adminShare: '618750.00',
      costTotal: '1475250.00',
      margin: '324750.00',
      marginRatio: '0.1804166667',
      marginPct: '18.04',
      breakEvenPrice: '1281437.13',
      formulaVersion: 'excel-v1',
    });
    expect(result.negativeMargin).toBe(false);
  });
  it('цена не меняет ФОТ; убыточная цена — предупреждение, а не ошибка', () => {
    const result = calculateProject({ ...golden, price: '900000' });
    expect(result.complete).toBe(true);
    expect(result.totals?.fotTotal).toBe('802500.00');
    expect(result.negativeMargin).toBe(true);
    expect(result.totals?.margin).toBe('-238875.00');
  });
  it('несколько одинаковых ресурсов считаются отдельными строками', () => {
    const result = calculateProject({
      ...golden,
      resources: [{ ...one('video'), quantity: 2 }],
    });
    expect(result.lines).toHaveLength(2);
    expect(result.totals?.fotTotal).toBe('80000.00');
  });
  it('сдельная ставка берёт диапазон объёма, ручная — заданную сумму', () => {
    const rates = new Map([
      [
        'piece',
        card('PER_UNIT', null, null, null, [
          {
            fromVolume: '0',
            toVolume: '10',
            fromInclusive: true,
            toInclusive: true,
            rate: '5000',
          },
          {
            fromVolume: '10',
            toVolume: null,
            fromInclusive: false,
            toInclusive: false,
            rate: '4000',
          },
        ]),
      ],
      ['manual', card('MANUAL', null, null, null)],
    ]);
    const result = calculateProject({
      ...golden,
      ratesByRole: rates,
      resources: [
        { ...one('piece'), units: '12' },
        { ...one('manual'), manualAmount: '15000' },
      ],
    });
    expect(result.totals?.fotTotal).toBe('63000.00');
  });
  it('недостающие данные не подменяются нулём — расчёт неполный', () => {
    const result = calculateProject({
      price: null,
      servicesCount: 0,
      profile: null,
      ratesByRole: new Map([
        [
          'ambiguous',
          [
            ...card('PER_PROJECT', null, null, '1'),
            ...card('PER_PROJECT', null, null, '2'),
          ],
        ],
        ['broken', card('FIXED_PLUS_PER_PROJECT', '100000', 4, null)],
        ['salary', card('FIXED', '100000', null, null)],
        ['piece', card('PER_UNIT', null, null, null)],
        ['manual', card('MANUAL', null, null, null)],
      ]),
      resources: [
        one('none'),
        one('ambiguous'),
        one('broken'),
        one('salary'),
        one('piece'),
        one('manual'),
      ],
    });
    expect(result.complete).toBe(false);
    expect(result.totals).toBeNull();
    expect(result.problems.map((p) => p.code)).toEqual([
      'PRICE_REQUIRED',
      'SERVICES_REQUIRED',
      'PARAMETERS_MISSING',
      'RATE_MISSING',
      'RATE_AMBIGUOUS',
      'RATE_INCOMPLETE',
      'SALARY_BASE_MISSING',
      'UNITS_REQUIRED',
      'MANUAL_AMOUNT_REQUIRED',
    ]);
  });
  it('без включённых ресурсов и при нулевой плановой выручке расчёт неполный', () => {
    const result = calculateProject({
      ...golden,
      profile: { ...PROFILE, plannedProjectsCount: 0 },
      resources: [one('ops', false)],
    });
    expect(result.problems.map((p) => p.code)).toEqual([
      'TEAM_REQUIRED',
      'PLANNED_REVENUE_INVALID',
    ]);
  });
  it('цена без убытка не считается, если знаменатель не больше нуля', () => {
    const result = calculateProject({
      ...golden,
      profile: { ...PROFILE, adminExpensesTotal: '12800000' },
    });
    expect(result.totals?.breakEvenPrice).toBeNull();
  });
});
