import { actualEconomics, type ActualEconomicsInput } from './actual-economics';

// Контроль Excel B24:B29 (ADR-25): синтетические оклады, итоги файла
const golden: ActualEconomicsInput = {
  checkAmount: '1800000',
  profile: {
    taxRate: '0.03',
    plannedProjectsCount: '5',
    avgAgencyCheck: '2560000',
    adminExpensesTotal: '4400000',
  },
  lines: [
    { amountKzt: '100000.00', status: 'APPROVED' },
    { amountKzt: '52500.00', status: 'APPROVED' },
  ],
  salaryShares: [
    { salaryKzt: '600000', plannedProjects: 4 },
    { salaryKzt: '450000', plannedProjects: 3 },
    { salaryKzt: '700000', plannedProjects: 2 },
  ],
  hasLinesNeedingReview: false,
};

describe('Расчётный факт экономики периода', () => {
  it('воспроизводит Excel B24:B29: 1 800 000 / 802 500 / 54 000 / 618 750 / 324 750 / 18,04%', () => {
    expect(actualEconomics(golden)).toEqual({
      status: 'CALCULATED',
      fotApproved: '152500.00',
      fotPreliminary: '0.00',
      salaryShare: '650000.00',
      fotTotal: '802500.00',
      taxAmount: '54000.00',
      adminShare: '618750.00',
      costTotal: '1475250.00',
      margin: '324750.00',
      marginPct: '0.1804166667',
    });
  });

  it('предварительные строки и корректировки со знаком входят в факт, но показываются отдельно', () => {
    const result = actualEconomics({
      ...golden,
      lines: [
        { amountKzt: '100000.00', status: 'APPROVED' },
        { amountKzt: '-10000.00', status: 'APPROVED' },
        { amountKzt: '62500.00', status: 'DRAFT' },
      ],
    });
    expect(result).toMatchObject({
      fotApproved: '90000.00',
      fotPreliminary: '62500.00',
      fotTotal: '802500.00',
    });
  });

  it('неполные данные — не считается, с причинами, а не модельная маржа', () => {
    expect(
      actualEconomics({
        ...golden,
        checkAmount: null,
        profile: null,
        salaryShares: [{ salaryKzt: '600000', plannedProjects: null }],
        hasLinesNeedingReview: true,
      }),
    ).toEqual({
      status: 'NOT_CALCULATED',
      reasons: [
        'CHECK_MISSING',
        'PARAMETERS_MISSING',
        'SALARY_BASE_MISSING',
        'LINES_NEED_REVIEW',
      ],
    });
  });
});
