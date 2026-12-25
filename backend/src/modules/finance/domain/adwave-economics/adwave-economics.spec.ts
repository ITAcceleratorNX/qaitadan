import { MoneyDecimal } from '../../../../platform/money/money';
import {
  adwaveEconomics,
  periodCosts,
  type CostData,
  type CostLine,
  type CostRun,
  type PeriodSpan,
} from './index';
import { planDeviation } from '../accruals/plan-deviation';

const NOV = '2026-11-01';
const DEC = '2026-12-01';
const JAN = '2027-01-01';
const zub: PeriodSpan = {
  id: 'zub-1',
  projectId: 'zub',
  startsOn: '2026-11-02',
  endsOn: '2026-12-01',
};
const run = (month: string, over: Partial<CostRun> = {}): CostRun => ({
  id: `run-${month.slice(5, 7)}`,
  month,
  locked: false,
  adjustmentIds: new Set(),
  salaries: [],
  ...over,
});
const part = (runMonth: string, month: string, amount: string) => ({
  runId: `run-${runMonth.slice(5, 7)}`,
  periodId: 'zub-1',
  assignmentId: 'a1',
  employeeId: 'e1',
  month,
  amount,
});
const data = (over: Partial<CostData> = {}): CostData => ({
  runs: [run(NOV)],
  parts: [
    part(NOV, NOV, '66818.1818181818'),
    part(NOV, DEC, '3181.8181818182'),
  ],
  issues: [],
  carryovers: [],
  adjustments: [],
  leads: [],
  outsiders: [],
  plannedProjects: () => 10,
  periods: [zub],
  ...over,
});
const sum = (lines: readonly CostLine[]) =>
  lines.reduce((s, l) => s.plus(l.amount), new MoneyDecimal(0)).toFixed(2);

const profile = {
  taxRate: '0.03',
  plannedProjectsCount: '5',
  avgAgencyCheck: '2560000',
  adminExpensesTotal: '4400000',
};
const line = (amount: string, over: Partial<CostLine> = {}): CostLine => ({
  kind: 'PART',
  month: NOV,
  employeeId: 'e1',
  amount,
  confirmed: false,
  runId: 'r',
  ...over,
});

describe('Расходы периода AdWave (ТЗ 2.6 §4)', () => {
  it('DR.ZUB: за весь срок 70 000 ₸, пока посчитан только ноябрь', () => {
    const result = periodCosts(zub, data());
    expect(sum(result.lines)).toBe('70000.00');
    expect(result.problems).toEqual([]);
  });

  it('ноябрь закрыт, декабрь открыт: перенос — тот же расход, а не второй', () => {
    const result = periodCosts(
      zub,
      data({
        runs: [run(NOV, { locked: true }), run(DEC)],
        parts: [...data().parts, part(DEC, DEC, '3181.8181818182')],
        carryovers: [part(NOV, DEC, '3181.8181818182')],
      }),
    );
    expect(sum(result.lines)).toBe('70000.00');
    expect(result.lines.every((l) => l.confirmed)).toBe(true);
  });

  it('назначение снято после закрытия: закреплённый перенос остаётся расходом', () => {
    const result = periodCosts(
      zub,
      data({
        runs: [run(NOV, { locked: true }), run(DEC)],
        carryovers: [part(NOV, DEC, '3181.8181818182')],
      }),
    );
    expect(sum(result.lines)).toBe('70000.00');
  });

  it('последнее назначение снято: старый расход не остаётся', () => {
    const result = periodCosts(zub, data({ parts: [] }));
    expect(result).toMatchObject({ lines: [], problems: [] });
  });

  it('расчёта нет или строка с пропуском — причина, а не ноль', () => {
    expect(periodCosts(zub, data({ runs: [], parts: [] })).problems).toEqual([
      { code: 'MONTH_NOT_CALCULATED', month: NOV },
      { code: 'MONTH_NOT_CALCULATED', month: DEC },
    ]);
    const issue = {
      runId: 'run-11',
      periodId: 'zub-1',
      assignmentId: 'a1',
      employeeId: 'e1',
      code: 'RATE_NOT_FIXED',
    };
    expect(periodCosts(zub, data({ issues: [issue, issue] })).problems).toEqual(
      [
        {
          code: 'LINES_NEED_REVIEW',
          assignmentId: 'a1',
          employeeId: 'e1',
          issue: 'RATE_NOT_FIXED',
        },
      ],
    );
  });

  it('штраф вычитается один раз; ещё не учтённая расчётом поправка не смешивается', () => {
    const adjustment = {
      projectId: 'zub',
      employeeId: 'e1',
      month: NOV,
      kind: 'PENALTY' as const,
      amount: '5000',
    };
    const result = periodCosts(
      zub,
      data({
        runs: [run(NOV, { adjustmentIds: new Set(['p1']) })],
        adjustments: [
          { id: 'p1', ...adjustment },
          { id: 'p2', ...adjustment },
          { id: 'p3', ...adjustment, projectId: 'other' },
        ],
      }),
    );
    expect(sum(result.lines)).toBe('65000.00');
  });

  it('поздняя поправка после окончания проекта — в последнем периоде, один раз', () => {
    const later = {
      ...zub,
      id: 'zub-2',
      startsOn: '2026-12-02',
      endsOn: '2026-12-31',
    };
    const source = data({
      runs: [
        run(NOV),
        run(DEC),
        run(JAN, { adjustmentIds: new Set(['late']) }),
      ],
      periods: [zub, later],
      adjustments: [
        {
          id: 'late',
          projectId: 'zub',
          employeeId: 'e1',
          month: JAN,
          kind: 'ADJUSTMENT',
          amount: '6000',
        },
      ],
    });
    const has = (p: PeriodSpan) =>
      periodCosts(p, source).lines.filter((l) => l.kind === 'ADJUSTMENT')
        .length;
    expect([has(zub), has(later)]).toEqual([0, 1]);
  });

  it('оклад тимлида: доля по плановому числу проектов, один раз за месяц', () => {
    const lead = (validFrom: string, lastDay: string | null) => ({
      projectId: 'zub',
      employeeId: 'lead',
      validFrom,
      lastDay,
    });
    const salaries = [
      {
        employeeId: 'lead',
        amount: '330000',
        projectIds: ['zub', 'b'],
        issue: null,
      },
    ];
    const november = data({
      runs: [run(NOV, { salaries })],
      parts: [],
      // Два отрезка одного проекта — одна доля
      leads: [
        lead('2026-11-02', '2026-11-10'),
        lead('2026-11-20', '2026-11-30'),
      ],
    });
    expect(periodCosts(zub, november).lines).toMatchObject([
      { kind: 'SALARY', amount: '33000', salary: { plannedProjects: 10 } },
    ]);
    // Декабрь не посчитан, а тимлид в проекте остаётся: оклад за декабрь неизвестен
    expect(
      periodCosts(zub, { ...november, leads: [lead('2026-11-02', null)] })
        .problems,
    ).toEqual([{ code: 'MONTH_NOT_CALCULATED', month: DEC }]);
    expect(
      periodCosts(zub, { ...november, plannedProjects: () => null }).problems,
    ).toEqual([
      { code: 'SALARY_BASE_MISSING', month: NOV, employeeId: 'lead' },
    ]);
  });

  it('месяц делят два периода проекта: доля оклада не распределяется без правила', () => {
    const next = {
      ...zub,
      id: 'zub-2',
      startsOn: '2026-12-02',
      endsOn: '2026-12-31',
    };
    const source = data({
      runs: [
        run(DEC, {
          salaries: [
            {
              employeeId: 'lead',
              amount: '330000',
              projectIds: ['zub'],
              issue: null,
            },
          ],
        }),
      ],
      parts: [],
      periods: [zub, next],
      leads: [
        { projectId: 'zub', employeeId: 'lead', validFrom: DEC, lastDay: null },
      ],
    });
    expect(periodCosts(next, source)).toMatchObject({
      lines: [],
      problems: [{ code: 'SALARY_SPLIT_RULE_MISSING', month: DEC }],
    });
  });
});

describe('Участник с ролью вне расчёта 2.2', () => {
  const designer = {
    projectId: 'zub',
    employeeId: 'designer',
    assignmentId: 'a-designer',
    validFrom: '2026-11-02',
    lastDay: null,
    coveredPeriodIds: [] as string[],
  };
  const codes = (over: Partial<CostData>) =>
    periodCosts(zub, data(over)).problems.map((p) => p.code);

  it('без начисления за проект ФОТ неполный: названы причина и сотрудник', () => {
    expect(periodCosts(zub, data({ outsiders: [designer] })).problems).toEqual([
      {
        code: 'ROLE_NOT_CALCULATED',
        employeeId: 'designer',
        assignmentId: 'a-designer',
      },
    ]);
  });
  it('строка общего реестра за период закрывает пропуск', () => {
    expect(
      codes({ outsiders: [{ ...designer, coveredPeriodIds: ['zub-1'] }] }),
    ).toEqual([]);
  });
  it('поправка проекта закрывает пропуск этого сотрудника, но не чужой', () => {
    const adjustment = (employeeId: string) => ({
      id: 'adj',
      projectId: 'zub',
      employeeId,
      month: NOV,
      kind: 'ADJUSTMENT' as const,
      amount: '180000',
    });
    const runs = [run(NOV, { adjustmentIds: new Set(['adj']) })];
    expect(
      codes({
        runs,
        outsiders: [designer],
        adjustments: [adjustment('designer')],
      }),
    ).toEqual([]);
    expect(
      codes({ runs, outsiders: [designer], adjustments: [adjustment('e1')] }),
    ).toEqual(['ROLE_NOT_CALCULATED']);
    // Штраф — не оплата работы
    expect(
      codes({
        runs,
        outsiders: [designer],
        adjustments: [{ ...adjustment('designer'), kind: 'PENALTY' }],
      }),
    ).toEqual(['ROLE_NOT_CALCULATED']);
  });
  it('участие вне срока периода и чужой проект не учитываются', () => {
    expect(
      codes({
        outsiders: [
          { ...designer, validFrom: '2026-10-01', lastDay: '2026-11-01' },
          { ...designer, projectId: 'other' },
        ],
      }),
    ).toEqual([]);
  });
});

describe('Себестоимость и маржа AdWave (ТЗ 2.6 §5, контроль «Юнит-экономика»)', () => {
  const plan = {
    calculationId: 'c',
    checkAmount: '1800000.00',
    fotTotal: '802500.00',
    taxAmount: '54000.00',
    adminShare: '618750.00',
    margin: '324750.00',
    marginPct: '0.1804166667',
    profile,
  };
  const economics = (lines: CostLine[], over = {}) =>
    adwaveEconomics({
      checkKzt: '1800000.00',
      profile,
      lines,
      gaps: [],
      ...over,
    });

  it('до изменения оценки факт равен плану, после — ФОТ +6 000, маржа −6 000', () => {
    const before = economics([line('172500'), line('630000')]);
    expect(before).toMatchObject({
      status: 'CALCULATED',
      fotTotal: '802500.00',
      costTotal: '1475250.00',
      margin: '324750.00',
    });
    const after = economics([line('172500'), line('636000')]);
    expect(after).toMatchObject({
      fotTotal: '808500.00',
      taxAmount: '54000.00',
      adminShare: '618750.00',
      costTotal: '1481250.00',
      margin: '318750.00',
      marginPct: '0.1770833333',
    });
    expect(planDeviation(plan, after)).toEqual({
      fotTotal: '6000.00',
      taxAmount: '0.00',
      adminShare: '0.00',
      costTotal: '6000.00',
      margin: '-6000.00',
      marginPoints: '-0.33',
    });
  });

  it('подтверждение части меняет категорию, а не сумму', () => {
    const draft = economics([line('100'), line('50')]);
    const mixed = economics([line('100', { confirmed: true }), line('50')]);
    expect(mixed).toMatchObject({
      fotApproved: '100.00',
      fotPreliminary: '50.00',
    });
    expect(mixed.fotTotal).toBe(draft.fotTotal);
  });

  it('пропуск блокирует только зависимые показатели', () => {
    expect(
      economics([line('100')], { gaps: ['LINES_NEED_REVIEW'] }),
    ).toMatchObject({
      status: 'NOT_CALCULATED',
      reasons: ['LINES_NEED_REVIEW'],
      fotTotal: null,
      fotKnown: '100.00',
      taxAmount: '54000.00',
      adminShare: '618750.00',
      costTotal: null,
      margin: null,
    });
    expect(
      economics([line('100')], {
        profile: { ...profile, plannedProjectsCount: '0' },
      }),
    ).toMatchObject({
      reasons: ['ADMIN_BASE_MISSING'],
      fotTotal: '100.00',
      taxAmount: '54000.00',
      adminShare: null,
      margin: null,
    });
    expect(
      economics([line('100')], { checkKzt: null, profile: null }),
    ).toMatchObject({
      reasons: ['CHECK_MISSING', 'PARAMETERS_MISSING'],
      fotTotal: '100.00',
    });
  });

  it('отрицательная маржа и отрицательный ФОТ сохраняются; при нулевом чеке нет процента', () => {
    expect(economics([line('2000000')]).margin).toBe('-872750.00');
    expect(economics([line('-500')]).fotTotal).toBe('-500.00');
    expect(economics([line('100')], { checkKzt: '0' })).toMatchObject({
      status: 'CALCULATED',
      margin: '-100.00',
      marginPct: null,
    });
    expect(planDeviation(null, economics([]))).toBeNull();
  });
});
