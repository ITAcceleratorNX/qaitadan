import type { PayrollTerm } from '../payroll-components';
import { INITIAL_PAYROLL_RULES } from '../payroll-rules';
import {
  type AdjustmentSource,
  type ParticipationInput,
  payrollMonth,
  planEntries,
  runLines,
} from '../production-payroll';
import {
  buildStatement,
  dependsOnPercent,
  type EmployeeHome,
  employeeHome,
  type StatementInput,
  type StatementSource,
  statementTotals,
} from '.';

const NOVEMBER = '2026-11-01';
const DECEMBER = '2026-12-01';
const HERE: EmployeeHome = {
  salary: { kind: 'HERE' },
  general: { kind: 'HERE' },
};

const rate = (fields: Partial<PayrollTerm> = {}): PayrollTerm => ({
  id: 'rate',
  scheme: 'PER_PROJECT',
  currency: 'KZT',
  fixedAmount: null,
  perProjectAmount: '90000.00',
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
/** Период с 10 ноября по 14 декабря: 15 рабочих дней в ноябре и 10 в декабре. */
const PERIOD = { from: '2026-11-10', to: '2026-12-14' };
const part = (
  term: PayrollTerm | null = rate(),
  fields: Partial<ParticipationInput> = {},
): ParticipationInput => ({
  assignmentId: 'a1',
  employeeId: 'e1',
  projectId: 'p1',
  period: { id: 'period', ...PERIOD },
  periodRules: INITIAL_PAYROLL_RULES,
  monthRules: INITIAL_PAYROLL_RULES,
  percentChoice: null,
  scope: [],
  accepted: [],
  segments: [
    {
      validFrom: PERIOD.from,
      ...PERIOD,
      term,
      missing: term ? null : 'RATE_NOT_AGREED',
      candidates: [],
    },
  ],
  ...fields,
});

const runOf = (
  month: string,
  participations: readonly ParticipationInput[],
  adjustments: readonly AdjustmentSource[] = [],
): StatementSource[] => {
  const lines = payrollMonth({
    month,
    calendar: {
      exceptions: [],
      confirmedMonths: new Set([NOVEMBER, DECEMBER]),
    },
    participations,
    pieces: [],
    salaries: [],
    commissions: [],
    adjustments,
    carried: new Map(),
  });
  return runLines(lines, planEntries(lines, []), {
    locked: false,
    approved: new Set(),
  });
};
const statement = (fields: Partial<StatementInput>) => {
  const lines = buildStatement({
    month: NOVEMBER,
    lines: [],
    partners: new Set(),
    homes: new Map(),
    settledElsewhere: new Map(),
    fixed: new Map(),
    ...fields,
  });
  return { lines, totals: statementTotals(lines) };
};
const line = (fields: Partial<StatementSource> = {}): StatementSource => ({
  key: 'salary:e1:2026-11',
  kind: 'SALARY',
  state: 'CALCULATED',
  employeeId: 'e1',
  projectId: null,
  projectPeriodId: null,
  assignmentId: null,
  paymentTermId: null,
  accrualId: 'accrual',
  amount: '300000.00',
  gaps: [],
  details: { formula: 'fixedAmount', paymentTermId: null },
  ...fields,
});

describe('ТЗ 3.3 §2: состав ведомости', () => {
  it('оклад 300 000 и ставки 70 000 и 50 000 — одна сумма 420 000; оклад другого направления не попадает', () => {
    const lines = [
      line(),
      line({ key: 'project:a1', projectId: 'p1', amount: '70000.00' }),
      line({ key: 'project:a2', projectId: 'p2', amount: '50000.00' }),
      line({ key: 'salary:e2:2026-11', employeeId: 'e2' }),
    ];
    const homes = new Map<string, EmployeeHome>([
      ['e1', HERE],
      [
        'e2',
        employeeHome(
          'dir',
          NOVEMBER,
          [
            { directionId: 'dir', adwavePay: false },
            { directionId: 'other', adwavePay: false },
          ],
          [{ directionId: 'other', effectiveMonth: NOVEMBER, versionNo: 1 }],
        ),
      ],
    ]);
    const { totals, ...built } = statement({ lines, homes });
    expect(totals.employees).toMatchObject({
      recipientCount: 2,
      accrued: '420000.00',
      payable: '420000.00',
    });
    expect(totals.separateCount).toBe(1);
    expect(
      built.lines.find(({ employeeId }) => employeeId === 'e2'),
    ).toMatchObject({
      section: 'SEPARATE',
      salaryDirectionId: 'other',
    });
  });

  it('партнёр 45 000 − 5 000 = 40 000 отдельно от сотрудников', () => {
    const { totals } = statement({
      lines: [
        line(),
        line({
          key: 'project:a9',
          employeeId: 'partner',
          projectId: 'p1',
          amount: '45000.00',
        }),
        line({
          key: 'adjustment:x',
          kind: 'ADJUSTMENT',
          employeeId: 'partner',
          projectId: 'p1',
          amount: '-5000.00',
        }),
      ],
      partners: new Set(['partner']),
    });
    expect(totals.partners).toMatchObject({
      recipientCount: 1,
      payable: '40000.00',
    });
    expect(totals.employees.payable).toBe('300000.00');
  });

  it('пропуск не становится нулём, «Ожидает события» не блокирует', () => {
    const { totals } = statement({
      lines: [
        line({
          state: 'NEEDS_CLARIFICATION',
          amount: null,
          gaps: ['RATE_NOT_AGREED'],
        }),
        line({
          key: 'commission',
          kind: 'COMMISSION',
          projectId: 'p1',
          state: 'AWAITING_EVENT',
          amount: null,
        }),
      ],
    });
    expect(totals).toMatchObject({ issueCount: 1, awaitingCount: 1 });
  });

  it('пропуск в окладе другого направления эту ведомость не блокирует', () => {
    const { totals } = statement({
      lines: [
        line({
          state: 'NEEDS_CLARIFICATION',
          amount: null,
          gaps: ['RATE_NOT_AGREED'],
        }),
      ],
      homes: new Map([
        [
          'e1',
          { ...HERE, salary: { kind: 'ELSEWHERE', directionId: 'other' } },
        ],
      ]),
    });
    expect(totals).toMatchObject({ issueCount: 0, separateCount: 1 });
  });

  it('общая поправка, которую утвердило другое направление, второй раз не платится', () => {
    const { lines, totals } = statement({
      lines: [
        line({ kind: 'ADJUSTMENT', key: 'adjustment:x', accrualId: 'x' }),
      ],
      settledElsewhere: new Map([['x', 'other']]),
    });
    expect(lines[0]).toMatchObject({
      section: 'SEPARATE',
      salaryDirectionId: 'other',
    });
    expect(totals.employees.payable).toBe('0.00');
  });

  it('поздняя поправка выплачивается сейчас, но относится к месяцу исходной строки', () => {
    const source = {
      id: 'source',
      key: 'project:a1:period:2026-11-10:2026-11',
      kind: 'PROJECT_RATE' as const,
      status: 'APPROVED' as const,
      month: NOVEMBER,
    };
    const { lines } = statement({
      month: DECEMBER,
      lines: runOf(
        DECEMBER,
        [part()],
        [
          {
            accrualId: 'late',
            employeeId: 'e1',
            projectId: 'p1',
            projectPeriodId: 'period',
            assignmentId: 'a1',
            paymentTermId: 'rate',
            amount: '5000.00',
            reason: 'Работа принята позже',
            isApproved: false,
            corrects: null,
            source,
          },
        ],
      ),
    });
    expect(
      lines.map(({ section, workMonth, amount }) => [
        section,
        workMonth,
        amount,
      ]),
    ).toEqual([
      ['CURRENT', NOVEMBER, '5000.00'],
      ['INCOMING', DECEMBER, '36000.00'],
    ]);
    expect(statementTotals(lines).employees.payable).toBe('41000.00');
  });
});

describe('ТЗ 3.3 §4: остаток ставки за договорный период', () => {
  it('90 000: ноябрь платит 54 000, остаток 36 000; декабрь платит 36 000 как входящий', () => {
    const november = statement({ lines: runOf(NOVEMBER, [part()]) });
    expect(november.totals.employees).toMatchObject({
      accrued: '54000.00',
      incoming: '0.00',
      payable: '54000.00',
      future: '36000.00',
    });
    const december = statement({
      month: DECEMBER,
      lines: runOf(DECEMBER, [part()]),
    });
    expect(december.totals.employees).toMatchObject({
      accrued: '0.00',
      incoming: '36000.00',
      payable: '36000.00',
      future: '0.00',
    });
    // Перенос находит начисление декабря по ключу части
    const future = november.lines.find(({ section }) => section === 'FUTURE');
    expect(future).toMatchObject({ accrualId: null, workMonth: DECEMBER });
    expect(december.lines[0]?.key).toBe(future?.key);
  });

  it('зафиксированная сумма части важнее новой', () => {
    const { totals } = statement({
      lines: runOf(NOVEMBER, [part()]),
      fixed: new Map([['project:a1:period:2026-11-10:2026-12', '35000.00']]),
    });
    expect(totals.employees).toMatchObject({
      payable: '54000.00',
      future: '35000.00',
    });
  });

  it('ставка за месяц остатка не создаёт', () => {
    const { lines } = statement({
      month: DECEMBER,
      lines: runOf(DECEMBER, [part(rate({ rateBasis: 'MONTH' }))]),
    });
    expect(lines.map(({ section }) => section)).toEqual(['CURRENT']);
  });

  it('ставка не согласована: остатка нет, но строка второго месяца видна как входящая', () => {
    const lines = runOf(DECEMBER, [part(rate({ perProjectAmount: null }))]);
    const built = statement({ month: DECEMBER, lines });
    expect(built.lines).toMatchObject([
      { section: 'INCOMING', state: 'NEEDS_CLARIFICATION', amount: null },
    ]);
    expect(built.totals.issueCount).toBe(1);
  });

  it('остаток, который зависит от процента, отмечен', () => {
    const built = (percent: Partial<PayrollTerm>, choice?: string) =>
      statement({
        lines: runOf(NOVEMBER, [
          part(rate(percent), {
            percentChoice: choice
              ? {
                  id: 'choice',
                  versionNo: 1,
                  source: 'MANUAL',
                  percent: choice,
                  reason: 'Решение',
                }
              : null,
          }),
        ]),
      }).lines.filter(({ section }) => section === 'FUTURE');
    expect(built({}).map(dependsOnPercent)).toEqual([false]);
    const [half] = built({ payPercentSource: 'MANUAL' }, '50');
    expect(half?.amount).toBe('18000.00');
    expect(half && dependsOnPercent(half)).toBe(true);
  });
});

describe('ADR-37 п. 3: где учитывается оклад', () => {
  const PRODUCTION = { directionId: 'b', adwavePay: false };
  const SECOND = { directionId: 'c', adwavePay: false };
  const ADWAVE = { directionId: 'a', adwavePay: true };
  const choose = (
    directionId: string,
    effectiveMonth: string,
    versionNo = 1,
  ) => ({
    directionId,
    effectiveMonth,
    versionNo,
  });
  const salaries = (
    ...args: [
      Parameters<typeof employeeHome>[2],
      Parameters<typeof employeeHome>[3],
    ]
  ) =>
    ['b', 'c'].map(
      (directionId) => employeeHome(directionId, NOVEMBER, ...args).salary.kind,
    );

  it('одно направление — выбор не нужен; несколько без выбора — не определено', () => {
    expect(salaries([PRODUCTION], [])).toEqual(['HERE', 'ELSEWHERE']);
    expect(salaries([PRODUCTION, SECOND], [])).toEqual([
      'UNDECIDED',
      'UNDECIDED',
    ]);
  });

  it('действует последняя начатая запись, при равном начале — внесённая позже', () => {
    const both = [PRODUCTION, SECOND];
    expect(salaries(both, [choose('b', DECEMBER)])).toEqual([
      'UNDECIDED',
      'UNDECIDED',
    ]);
    expect(
      salaries(both, [choose('b', NOVEMBER), choose('c', NOVEMBER, 2)]),
    ).toEqual(['ELSEWHERE', 'HERE']);
  });

  it('из выбранного направления сотрудник вышел — выбор нужен заново', () => {
    const third = { directionId: 'd', adwavePay: false };
    expect(salaries([PRODUCTION, third], [choose('c', NOVEMBER)])).toEqual([
      'UNDECIDED',
      'UNDECIDED',
    ]);
  });

  it('AdWave обычный оклад не платит: рядом с одним Production выбор не нужен', () => {
    // Прежняя запись «оклад в AdWave» ничего не меняет
    for (const choices of [[], [choose('a', NOVEMBER)]])
      expect(
        employeeHome('b', NOVEMBER, [ADWAVE, PRODUCTION], choices),
      ).toEqual({ salary: { kind: 'HERE' }, general: { kind: 'HERE' } });
    expect(
      salaries([SECOND, ADWAVE, PRODUCTION], [choose('a', NOVEMBER)]),
    ).toEqual(['UNDECIDED', 'UNDECIDED']);
  });
});
