import {
  participationMonths,
  periodEconomics,
  type PeriodEconomicsSource,
} from './period-economics';

// Контроль Excel B24:B29 (ADR-25): синтетические оклады, итоги файла
const source: PeriodEconomicsSource = {
  startsOn: '2027-01-10',
  endsOn: '2027-02-09',
  checkKzt: '1800000.00',
  plan: {
    calculationId: 'calc',
    checkAmount: '1800000.00',
    fotTotal: '780000.00',
    taxAmount: '54000.00',
    adminShare: '618750.00',
    margin: '347250.00',
    marginPct: '0.1929166667',
    profile: {
      taxRate: '0.03',
      plannedProjectsCount: '5',
      avgAgencyCheck: '2560000',
      adminExpensesTotal: '4400000',
    },
  },
  lines: [
    {
      employeeId: 'e1',
      kind: 'PROJECT_RATE',
      status: 'APPROVED',
      accrualMonth: '2027-01-01',
      amountKzt: '100000.00',
      plannedProjects: null,
    },
    {
      employeeId: 'e2',
      kind: 'PER_UNIT',
      status: 'DRAFT',
      accrualMonth: '2027-01-01',
      amountKzt: '52500.00',
      plannedProjects: null,
    },
    {
      employeeId: 'e2',
      kind: 'PER_UNIT',
      status: 'CANCELLED',
      accrualMonth: '2027-01-01',
      amountKzt: '999.00',
      plannedProjects: null,
    },
  ],
  assignments: [
    { employeeId: 'e1', validFrom: '2026-12-01', validTo: '2027-02-01' },
    { employeeId: 'e2', validFrom: '2027-01-10', validTo: null },
    { employeeId: 'e3', validFrom: '2027-02-01', validTo: null },
  ],
  salaries: [
    salary('e1', '2027-01-01', '600000.00', 4),
    salary('e1', '2027-02-01', '600000.00', 4),
    salary('e2', '2027-01-01', '450000.00', 3),
    salary('e3', '2027-02-01', '700000.00', 2),
  ],
};

function salary(
  employeeId: string,
  accrualMonth: string,
  amountKzt: string,
  plannedProjects: number,
) {
  return {
    employeeId,
    kind: 'SALARY',
    status: 'APPROVED',
    accrualMonth,
    amountKzt,
    plannedProjects,
  };
}

describe('План и расчётный факт договорного периода', () => {
  it('месяцы участия: период включает конец, назначение — нет', () => {
    expect(
      participationMonths(
        '2027-01-10',
        '2027-02-09',
        '2026-12-01',
        '2027-02-01',
      ),
    ).toEqual(['2027-01-01']);
    expect(
      participationMonths('2027-01-10', '2027-02-09', '2027-01-20', null),
    ).toEqual(['2027-01-01', '2027-02-01']);
    expect(
      participationMonths('2027-01-10', '2027-02-09', '2027-02-10', null),
    ).toEqual([]);
  });

  it('Excel B24:B29: оклады только за месяцы участия, факт 802 500, отклонение от плана', () => {
    const result = periodEconomics(source);
    expect(result.salaryShares.map((s) => [s.employeeId, s.month])).toEqual([
      ['e1', '2027-01-01'],
      ['e2', '2027-01-01'],
      ['e3', '2027-02-01'],
    ]);
    expect(result.actual).toMatchObject({
      status: 'CALCULATED',
      fotApproved: '100000.00',
      fotPreliminary: '52500.00',
      fotTotal: '802500.00',
      margin: '324750.00',
    });
    expect(result.deviation).toEqual({
      fotTotal: '22500.00',
      taxAmount: '0.00',
      adminShare: '0.00',
      costTotal: '22500.00',
      margin: '-22500.00',
      marginPoints: '-1.25',
    });
  });

  it('без плана, суммы договора или с «Требует уточнения» — причины вместо маржи', () => {
    const result = periodEconomics({
      ...source,
      plan: null,
      checkKzt: null,
      salaries: [
        {
          ...salary('e1', '2027-01-01', '0', 4),
          status: 'NEEDS_REVIEW',
          amountKzt: null,
        },
      ],
    });
    expect(result.actual).toEqual({
      status: 'NOT_CALCULATED',
      reasons: ['CHECK_MISSING', 'PARAMETERS_MISSING', 'LINES_NEED_REVIEW'],
    });
    expect(result.deviation).toBeNull();
  });
});
