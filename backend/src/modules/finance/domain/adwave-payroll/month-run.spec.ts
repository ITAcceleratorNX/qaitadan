import {
  RULES,
  SALARY_TIERS,
  TEAM_LEAD,
  targetologist,
} from '../../../../../test/support/adwave-payroll';
import {
  calculateMonthRun,
  type MonthRunInput,
  type RunAssignment,
  type RunEvaluation,
  type RunRate,
} from './month-run';
import { toTenge } from './month-summary';
import type { RateTerms } from './types';

const NOV = '2026-11-01';

const params = (terms: RateTerms, tiers = terms.qualityTiers) => ({
  bonusStep: terms.bonusStep,
  components: Object.entries(terms.components).map(([code, v]) => ({
    code,
    state: v?.state ?? 'NEEDS_CLARIFICATION',
    amount: v?.amount ?? null,
    percent: v?.percent ?? null,
  })),
  tiers,
});

const assignment = (overrides: Partial<RunAssignment>): RunAssignment => ({
  id: 'a',
  projectId: 'pythagoras',
  employeeId: 'first',
  projectRoleId: 'role-target',
  roleCode: 'TARGETOLOGIST',
  validFrom: '2026-11-13',
  lastDay: null,
  sharePercent: '100',
  ...overrides,
});

const evaluation = (overrides: Partial<RunEvaluation>): RunEvaluation => ({
  periodId: 'p',
  employeeId: 'first',
  projectRoleId: 'role-target',
  initiative: 3,
  launches: 3,
  creatives: 3,
  communication: 3,
  metrics: 3,
  bonusDecision: true,
  ...overrides,
});

function input(overrides: Partial<MonthRunInput> = {}): MonthRunInput {
  const middle = params(targetologist('MIDDLE'));
  // Middle без KPI и бонуса периода: фикса + пролонгация + качество = 70 000 ₸ за период
  const rates: RunRate[] = [
    {
      assignmentId: 'first-a',
      periodId: 'p',
      rateGrade: 'MIDDLE',
      parameters: middle,
    },
    {
      assignmentId: 'next-a',
      periodId: 'p',
      rateGrade: 'MIDDLE',
      parameters: middle,
    },
    {
      assignmentId: 'lead-a',
      periodId: 'p',
      rateGrade: null,
      parameters: params(TEAM_LEAD, SALARY_TIERS),
    },
  ];
  return {
    month: NOV,
    calculatedOn: '2026-12-01',
    rules: RULES,
    periods: [
      {
        id: 'p',
        projectId: 'pythagoras',
        clientId: 'client',
        startsOn: '2026-11-13',
        endsOn: '2026-12-12',
        facts: {
          serviceId: 'target',
          isTemporary: false,
          projectAmount: '300000',
          kpiAmount: null,
          isRefund: false,
          terminatedOn: null,
          suspendedOn: null,
          churnReason: null,
        },
      },
    ],
    clientPeriods: [
      {
        periodId: 'p',
        clientId: 'client',
        startsOn: '2026-11-13',
        endsOn: '2026-12-12',
        previousPeriodId: null,
        confirmedNo: 13,
      },
    ],
    assignments: [
      assignment({ id: 'first-a', lastDay: '2026-11-18' }),
      assignment({ id: 'next-a', employeeId: 'next', validFrom: '2026-11-19' }),
      assignment({
        id: 'lead-a',
        employeeId: 'lead',
        projectRoleId: 'role-lead',
        roleCode: 'TEAM_LEAD',
      }),
    ],
    rates,
    evaluations: [
      // Порядок строк не важен: оценка находится по периоду, сотруднику и роли
      evaluation({ employeeId: 'lead', projectRoleId: 'role-lead' }),
      evaluation({ employeeId: 'next' }),
      evaluation({}),
    ],
    tiktokServiceIds: new Set(['tiktok']),
    adjustments: [],
    openingBalances: [],
    calendarExceptions: [],
    firstRun: false,
    ...overrides,
  };
}

const employee = (run: ReturnType<typeof calculateMonthRun>, id: string) =>
  run.employees.find((e) => e.employeeId === id);

describe('AdWave: расчёт месяца по снимку данных', () => {
  it('передача: первый до 18.11, получатель с 19.11 по исходной ставке; остаток — на декабрь', () => {
    const run = calculateMonthRun(input());
    expect(run.items.map((i) => [i.employeeId, i.result?.amount])).toEqual([
      ['first', '70000'],
      ['next', '70000'],
      ['lead', '35000'],
    ]);
    expect(toTenge(employee(run, 'first')?.newParts ?? '0')).toBe('13333');
    const next = employee(run, 'next');
    expect(toTenge(next?.newParts ?? '0')).toBe('26667');
    expect(next?.future.map((f) => [f.month, toTenge(f.amount)])).toEqual([
      ['2026-12-01', '30000'],
    ]);
  });

  it('оклад тимлида — один раз по шкале проектов, вместе с его частями', () => {
    const lead = employee(calculateMonthRun(input()), 'lead');
    expect(lead?.salary).toMatchObject({
      amount: '250000',
      projectIds: ['pythagoras'],
    });
    expect(toTenge(lead?.monthTotal ?? '0')).toBe('270000');
  });

  it('оценка предыдущего исполнителя не переносится на получателя', () => {
    const run = calculateMonthRun(
      input({
        evaluations: [
          evaluation({}),
          evaluation({ employeeId: 'lead', projectRoleId: 'role-lead' }),
        ],
      }),
    );
    const next = employee(run, 'next');
    expect(next?.complete).toBe(false);
    expect(next?.issues.map((i) => i.code)).toContain(
      'QUALITY_DECISION_MISSING',
    );
    expect(employee(run, 'first')?.complete).toBe(true);
  });

  it('незакреплённая ставка помечает только свою строку, остальные считаются', () => {
    const base = input();
    const run = calculateMonthRun({
      ...base,
      rates: base.rates.filter((r) => r.assignmentId !== 'next-a'),
    });
    expect(run.issues).toContainEqual(
      expect.objectContaining({ code: 'RATE_NOT_FIXED', employeeId: 'next' }),
    );
    expect(employee(run, 'next')).toBeUndefined();
    expect(employee(run, 'first')?.complete).toBe(true);
  });

  it('первый запуск без входящего остатка и с переходящими проектами — пропуск', () => {
    const run = calculateMonthRun(
      input({ month: '2026-12-01', firstRun: true }),
    );
    expect(run.issues).toContainEqual({ code: 'OPENING_BALANCE_UNKNOWN' });
    const confirmedZero = calculateMonthRun(
      input({
        month: '2026-12-01',
        firstRun: true,
        openingBalances: [
          { employeeId: 'next', month: '2026-12-01', amount: '0' },
        ],
      }),
    );
    expect(confirmedZero.issues).not.toContainEqual({
      code: 'OPENING_BALANCE_UNKNOWN',
    });
  });

  it('декабрь: часть ноябрьского периода — входящий остаток, а не новые части', () => {
    const next = employee(
      calculateMonthRun(input({ month: '2026-12-01' })),
      'next',
    );
    expect(toTenge(next?.incoming ?? '0')).toBe('30000');
    expect(next?.newParts).toBe('0');
  });

  describe('перенос закрытого месяца (ТЗ 2.3–2.4 §4)', () => {
    const carried = {
      assignmentId: 'next-a',
      employeeId: 'next',
      roleCode: 'TARGETOLOGIST' as const,
      periodId: 'p',
      projectId: 'pythagoras',
      periodStartsOn: '2026-11-13',
      month: '2026-12-01',
      from: '2026-12-01',
      to: '2026-12-12',
      days: 9,
      periodDays: 21,
      sharePercent: '100',
      fullAmount: '70000',
      // Закреплено при закрытии ноября: пересчёт декабря эту сумму не меняет
      amount: '31000',
    };

    it('закреплённая сумма заменяет пересчитанную часть, входит один раз', () => {
      const run = calculateMonthRun(
        input({ month: '2026-12-01', carryovers: [carried] }),
      );
      const next = employee(run, 'next');
      expect(next?.incoming).toBe('31000');
      const parts = run.parts.filter(
        (p) => p.assignmentId === 'next-a' && p.month === '2026-12-01',
      );
      expect(parts).toHaveLength(1);
      expect(parts[0]).toMatchObject({ amount: '31000', carried: true });
    });

    it('перенос без пересчитанной строки всё равно входит в месяц один раз', () => {
      const base = input({ month: '2026-12-01', carryovers: [carried] });
      const run = calculateMonthRun({
        ...base,
        assignments: base.assignments.filter((a) => a.id !== 'next-a'),
      });
      expect(employee(run, 'next')?.incoming).toBe('31000');
    });

    it('перенос другого месяца не учитывается', () => {
      const run = calculateMonthRun(
        input({
          month: '2026-12-01',
          carryovers: [{ ...carried, month: '2027-01-01' }],
        }),
      );
      expect(toTenge(employee(run, 'next')?.incoming ?? '0')).toBe('30000');
    });
  });

  it('один набор данных даёт один результат', () => {
    expect(JSON.stringify(calculateMonthRun(input()))).toBe(
      JSON.stringify(calculateMonthRun(input())),
    );
  });
});
