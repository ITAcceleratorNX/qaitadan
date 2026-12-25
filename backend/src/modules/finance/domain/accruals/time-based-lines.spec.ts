import { derivedMonthPlan } from './month-factor';
import {
  projectRateLine,
  type ProjectRateInput,
  type ProjectRateTerm,
} from './project-rate-line';
import { salaryLine, type SalaryInput, type SalaryTerm } from './salary-line';
import { MoneyDecimal } from '../../../../platform/money/money';
import { monthWorkingDays, type CalendarMonth } from './work-calendar';

// Февраль 2027: 1-е — понедельник, 20 будних дней; с 15-го — 10 рабочих дней
const FEBRUARY: CalendarMonth = {
  month: '2027-02-01',
  confirmed: true,
  exceptions: [],
};

describe('Производственный календарь и производный план', () => {
  it('считает будни и исключения: праздник в будний день и рабочую субботу', () => {
    expect(monthWorkingDays(FEBRUARY)).toBe(20);
    expect(
      monthWorkingDays({
        ...FEBRUARY,
        exceptions: [
          { day: '2027-02-15', isWorking: false },
          { day: '2027-02-20', isWorking: true },
        ],
      }),
    ).toBe(20);
    expect(
      monthWorkingDays({
        ...FEBRUARY,
        exceptions: [{ day: '2027-02-15', isWorking: false }],
      }),
    ).toBe(19);
  });

  it('ТЗ §6: 10 из 20 рабочих дней — план 20 → 10', () => {
    expect(derivedMonthPlan(20, '0.5000000000')).toEqual({
      raw: '10.0000000000',
      value: 10,
    });
    expect(derivedMonthPlan(20, '0.3500000000').value).toBe(7);
    expect(derivedMonthPlan(3, '0.5000000000')).toEqual({
      raw: '1.5000000000',
      value: 1,
    });
  });
});

const SALARY_TERM: SalaryTerm = {
  id: 't1',
  currency: 'KZT',
  fixedAmount: '300000.00',
  validFrom: '2026-01-01',
  validTo: null,
};
const RATE_TERM: ProjectRateTerm = {
  id: 't1',
  rateBasis: 'CONTRACT_PERIOD',
  payPercentSource: 'NOT_APPLIED',
  scheme: 'FIXED_PLUS_PER_PROJECT',
  currency: 'KZT',
  fixedAmount: '300000.00',
  perProjectAmount: '70000.00',
};

describe('Оклад за месяц', () => {
  const input: SalaryInput = {
    employeeId: 'e1',
    month: '2027-02-01',
    terms: [SALARY_TERM],
  };

  it('полный месяц — сумма оклада, один ключ на сотрудника и месяц', () => {
    expect(salaryLine(input)).toMatchObject({
      kind: 'SALARY',
      status: 'DRAFT',
      amount: '300000.00',
      idempotencyKey: 'salary:e1:2027-02',
      accrualMonth: '2027-02-01',
      formulaVersion: 'accruals-v2',
      breakdown: { paymentTermId: 't1', blockers: [] },
    });
  });

  it('нет окладных условий — строки нет', () => {
    expect(salaryLine({ ...input, terms: [] })).toBeNull();
  });

  it.each([
    [{ hiredOn: '2027-02-10' }, 'SALARY_PARTIAL_MONTH'],
    [{ dismissedOn: '2027-02-10' }, 'SALARY_PARTIAL_MONTH'],
    [
      {
        terms: [{ ...SALARY_TERM, validTo: '2027-02-14' }],
      },
      'SALARY_PARTIAL_MONTH',
    ],
    [
      {
        terms: [
          { ...SALARY_TERM, validTo: '2027-02-14' },
          { ...SALARY_TERM, id: 't2', validFrom: '2027-02-15' },
        ],
      },
      'TERMS_CHANGED_IN_MONTH',
    ],
    [{ terms: [{ ...SALARY_TERM, fixedAmount: null }] }, 'RATE_NOT_AGREED'],
  ])(
    'правило не утверждено (%j) — «Требует уточнения» без суммы',
    (changes, blocker) => {
      expect(salaryLine({ ...input, ...changes })).toMatchObject({
        status: 'NEEDS_REVIEW',
        amount: null,
        blockerCode: blocker,
      });
    },
  );
});

describe('Ставка за проект', () => {
  const input: ProjectRateInput = {
    month: '2027-02-01',
    assignment: { id: 'a1', validFrom: '2027-02-01', validTo: null },
    periods: [{ startsOn: '2027-02-01', endsOn: '2027-04-30' }],
    term: RATE_TERM,
  };

  it('ТЗ §5: оклад 300 000 и два проекта по 70 000 — 440 000, оклад не делится между проектами', () => {
    const salary = salaryLine({
      employeeId: 'e1',
      month: '2027-02-01',
      terms: [
        {
          id: 't1',
          currency: 'KZT',
          fixedAmount: '300000.00',
          validFrom: '2026-01-01',
          validTo: null,
        },
      ],
    });
    const rates = ['a1', 'a2'].map((id) =>
      projectRateLine({ ...input, assignment: { ...input.assignment, id } }),
    );
    expect(rates.map((line) => line?.idempotencyKey)).toEqual([
      'project:a1:2027-02',
      'project:a2:2027-02',
    ]);
    const total = [salary, ...rates].reduce(
      (sum, line) => sum.plus(line?.amount ?? 'NaN'),
      new MoneyDecimal(0),
    );
    expect(total.toFixed(2)).toBe('440000.00');
  });

  it('ТЗ §6: старт 15-го при 10 из 20 рабочих дней — 35 000 с сохранёнными днями', () => {
    expect(
      projectRateLine({
        ...input,
        assignment: { ...input.assignment, validFrom: '2027-02-15' },
      }),
    ).toMatchObject({
      status: 'DRAFT',
      amount: '35000.00',
      unitRate: '70000.00',
      factor: '0.5000000000',
      workingDays: 10,
      monthWorkingDays: 20,
      breakdown: { startsOn: '2027-02-15' },
    });
  });

  it('ручная схема берёт сумму из условий назначения', () => {
    expect(
      projectRateLine({
        ...input,
        term: { ...RATE_TERM, scheme: 'MANUAL', fixedAmount: '90000.00' },
      })?.amount,
    ).toBe('90000.00');
  });

  it.each<[string, Partial<ProjectRateInput>, string]>([
    ['нет условий', { term: null }, 'RATE_NOT_AGREED'],
    [
      'ручная схема без суммы',
      {
        term: {
          id: 't1',
          scheme: 'MANUAL',
          currency: 'KZT',
          fixedAmount: null,
          perProjectAmount: null,
          rateBasis: 'CONTRACT_PERIOD',
          payPercentSource: 'NOT_APPLIED',
        },
      },
      'RATE_NOT_AGREED',
    ],
    [
      'ставка зависит от процента',
      { term: { ...RATE_TERM, payPercentSource: 'PLAN_COMPLETION' } },
      'PRODUCTION_RUN_REQUIRED',
    ],
    [
      'ставка за месяц',
      { term: { ...RATE_TERM, rateBasis: 'MONTH' } },
      'PRODUCTION_RUN_REQUIRED',
    ],
    [
      'период ставки не выбран',
      { term: { ...RATE_TERM, rateBasis: null } },
      'PRODUCTION_RUN_REQUIRED',
    ],
    [
      'ставка сменилась внутри месяца',
      { termsChanged: true },
      'TERMS_CHANGED_IN_MONTH',
    ],
    [
      'остаток длинного периода короче месяца',
      { periods: [{ startsOn: '2027-01-10', endsOn: '2027-02-20' }] },
      'ASSIGNMENT_ENDS_IN_MONTH',
    ],
  ])('%s — «Требует уточнения»', (_name, changes, blocker) => {
    expect(projectRateLine({ ...input, ...changes })).toMatchObject({
      status: 'NEEDS_REVIEW',
      amount: null,
      blockerCode: blocker,
    });
  });

  // Таблица учёта Qaitadan, ноябрь 2026: колонки AM/AN и AS/AT
  it.each([
    [
      'Oilau',
      '300000.00',
      '2026-11-20',
      '2026-12-19',
      '100000.00',
      '200000.00',
    ],
    ['KENSE', '300000.00', '2026-11-25', '2026-12-24', '54545.45', '245454.55'],
    ['TECHNO', '100000.00', '2026-11-18', '2026-12-17', '40909.09', '59090.91'],
    [
      'KENSE, таргет',
      '100000.00',
      '2026-11-25',
      '2026-12-24',
      '18181.82',
      '81818.18',
    ],
  ])(
    '%s: %s за %s — %s делится по рабочим дням проекта',
    (_name, rate, startsOn, endsOn, november, december) => {
      const amounts = ['2026-11-01', '2026-12-01', '2027-01-01'].map(
        (month) =>
          projectRateLine({
            month,
            assignment: { id: 'a1', validFrom: startsOn, validTo: null },
            periods: [{ startsOn, endsOn }],
            term: { ...RATE_TERM, perProjectAmount: rate },
          })?.amount,
      );
      expect(amounts).toEqual([november, december, undefined]);
    },
  );

  it('проект с 1 по 30 ноября — вся ставка в ноябре', () => {
    expect(
      projectRateLine({
        ...input,
        month: '2026-11-01',
        assignment: { id: 'a1', validFrom: '2026-11-01', validTo: null },
        periods: [{ startsOn: '2026-11-01', endsOn: '2026-11-30' }],
      }),
    ).toMatchObject({ amount: '70000.00', workingDays: null });
  });

  it('продление в середине месяца: хвост старого периода и начало нового', () => {
    const line = projectRateLine({
      ...input,
      month: '2026-12-01',
      assignment: { id: 'a1', validFrom: '2026-11-20', validTo: null },
      periods: [
        { startsOn: '2026-11-20', endsOn: '2026-12-19' },
        { startsOn: '2026-12-20', endsOn: '2027-01-19' },
      ],
    });
    // 70 000 × 14/21 + 70 000 × 9/22
    expect(line).toMatchObject({
      status: 'DRAFT',
      amount: '75303.03',
      factor: null,
      workingDays: null,
      breakdown: {
        slices: [
          { workingDays: 14, sliceWorkingDays: 21 },
          { workingDays: 9, sliceWorkingDays: 22 },
        ],
      },
    });
  });

  it('договор на три месяца — три ставки, а не одна', () => {
    const total = ['2026-11', '2026-12', '2027-01', '2027-02']
      .map(
        (month) =>
          projectRateLine({
            ...input,
            month: `${month}-01`,
            assignment: { id: 'a1', validFrom: '2026-11-20', validTo: null },
            periods: [{ startsOn: '2026-11-20', endsOn: '2027-02-19' }],
          })?.amount ?? '0',
      )
      .reduce((sum, amount) => sum.plus(amount), new MoneyDecimal(0));
    expect(total.toFixed(0)).toBe('210000');
  });

  it('уход посреди срока: по отработанным дням, последний день оплачивается', () => {
    // KENSE, 100 000 ₸, 25.11–24.12, последний день участия — 10.12 (validTo не входит)
    const amount = (
      month: string,
      id: string,
      from: string,
      to: string | null,
    ) =>
      projectRateLine({
        month,
        assignment: { id, validFrom: from, validTo: to },
        periods: [{ startsOn: '2026-11-25', endsOn: '2026-12-24' }],
        term: { ...RATE_TERM, perProjectAmount: '100000.00' },
      });
    expect(amount('2026-11-01', 'a1', '2026-11-25', '2026-12-11')?.amount).toBe(
      '18181.82',
    );
    expect(
      amount('2026-12-01', 'a1', '2026-11-25', '2026-12-11'),
    ).toMatchObject({
      status: 'DRAFT',
      amount: '36363.64',
      workingDays: 8,
      monthWorkingDays: 22,
    });
    // Замена с 11.12 получает остаток: 10 из 22 дней
    expect(amount('2026-12-01', 'a2', '2026-12-11', null)?.amount).toBe(
      '45454.55',
    );
  });

  it('назначение до первого числа следующего месяца — полный месяц', () => {
    expect(
      projectRateLine({
        ...input,
        assignment: { ...input.assignment, validTo: '2027-03-01' },
      }),
    ).toMatchObject({ status: 'DRAFT', amount: '70000.00' });
  });

  it.each<[string, Partial<ProjectRateInput>]>([
    [
      'оклад без доплаты за проект',
      { term: { ...RATE_TERM, scheme: 'FIXED' } },
    ],
    ['сдельная схема', { term: { ...RATE_TERM, scheme: 'PER_UNIT' } }],
    [
      'назначение начинается после месяца',
      { assignment: { id: 'a1', validFrom: '2027-03-01', validTo: null } },
    ],
    [
      'назначение закончилось до месяца',
      {
        assignment: {
          id: 'a1',
          validFrom: '2027-01-10',
          validTo: '2027-02-01',
        },
      },
    ],
  ])('%s — проектной ставки нет', (_name, changes) => {
    expect(projectRateLine({ ...input, ...changes })).toBeNull();
  });
});
