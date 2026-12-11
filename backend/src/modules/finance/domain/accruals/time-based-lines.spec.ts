import { derivedMonthPlan, monthFactor } from './month-factor';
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

describe('Производственный календарь и коэффициент неполного месяца', () => {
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

  it('ТЗ §6: 10 из 20 рабочих дней — коэффициент 0,5, план 20 → 10', () => {
    const factor = monthFactor('2027-02-01', '2027-02-15', FEBRUARY);
    expect(factor).toEqual({
      factor: '0.5000000000',
      workingDays: 10,
      monthWorkingDays: 20,
      startsOn: '2027-02-15',
    });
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

  it('старт до месяца — полный месяц без календаря; неполный месяц требует подтверждённого календаря', () => {
    expect(monthFactor('2027-02-01', '2027-01-20', null)).toMatchObject({
      factor: '1.0000000000',
      workingDays: null,
    });
    for (const calendar of [
      null,
      { ...FEBRUARY, confirmed: false },
      { ...FEBRUARY, month: '2027-03-01' },
    ])
      expect(monthFactor('2027-02-01', '2027-02-15', calendar)).toEqual({
        blocker: 'CALENDAR_NOT_CONFIRMED',
      });
  });

  it('старт в выходной считается со следующего рабочего дня', () => {
    expect(monthFactor('2027-02-01', '2027-02-13', FEBRUARY)).toMatchObject({
      workingDays: 10,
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
      formulaVersion: 'accruals-v1',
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

describe('Месячная ставка за проект', () => {
  const input: ProjectRateInput = {
    month: '2027-02-01',
    assignment: { id: 'a1', validFrom: '2027-01-10', validTo: null },
    period: { startsOn: '2027-01-10', endsOn: '2027-04-09' },
    term: RATE_TERM,
    calendar: FEBRUARY,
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

  it('дата старта — поздняя из назначения и договорного периода', () => {
    expect(
      projectRateLine({
        ...input,
        period: { startsOn: '2027-02-15', endsOn: null },
      })?.amount,
    ).toBe('35000.00');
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
        },
      },
      'RATE_NOT_AGREED',
    ],
    [
      'нет даты старта',
      { period: { startsOn: null, endsOn: null } },
      'START_DATE_MISSING',
    ],
    [
      'неполный месяц без подтверждённого календаря',
      {
        assignment: { id: 'a1', validFrom: '2027-02-15', validTo: null },
        calendar: { ...FEBRUARY, confirmed: false },
      },
      'CALENDAR_NOT_CONFIRMED',
    ],
    [
      'назначение заканчивается в месяце',
      {
        assignment: {
          id: 'a1',
          validFrom: '2027-01-10',
          validTo: '2027-02-20',
        },
      },
      'ASSIGNMENT_ENDS_IN_MONTH',
    ],
    [
      'договорный период заканчивается в месяце',
      { period: { startsOn: '2027-01-10', endsOn: '2027-02-09' } },
      'ASSIGNMENT_ENDS_IN_MONTH',
    ],
  ])('%s — «Требует уточнения»', (_name, changes, blocker) => {
    expect(projectRateLine({ ...input, ...changes })).toMatchObject({
      status: 'NEEDS_REVIEW',
      amount: null,
      blockerCode: blocker,
    });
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
