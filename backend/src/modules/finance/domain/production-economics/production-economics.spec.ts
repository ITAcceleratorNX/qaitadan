import { MoneyDecimal } from '../../../../platform/money/money';
import {
  compareRoles,
  costsByMonth,
  lateAdjustments,
  productionCosts,
  productionComposition,
  productionDeviation,
  productionEconomics,
  productionPlan,
  productionReasonsFor,
  productionTotals,
  separateBonuses,
  type CostAssignment,
  type ProductionReportRow,
  type ProjectCostData,
  type StoredCost,
} from './index';
import { filterPeriods, sortPeriods } from '../period-report';

const PROFILE = {
  taxRate: '0.03',
  plannedProjectsCount: '5',
  avgAgencyCheck: '2560000',
  adminExpensesTotal: '4400000',
};
const DEC = '2026-12-01';
const PERIOD = { id: 'p1', startsOn: DEC, endsOn: '2026-12-31' };

let seq = 0;
const cost = (over: Partial<StoredCost> = {}): StoredCost => ({
  id: `c${String(++seq)}`,
  version: 1,
  kind: 'PROJECT_RATE',
  status: 'APPROVED',
  employeeId: 'smm',
  contractor: false,
  periodId: 'p1',
  assignmentId: null,
  acceptanceId: null,
  month: DEC,
  amount: '0.00',
  blockerCode: null,
  plannedProjects: null,
  slices: [],
  adjusts: null,
  createdAt: '2026-12-31T08:00:00.000Z',
  updatedAt: '2026-12-31T08:00:00.000Z',
  ...over,
});
const member = (
  id: string,
  employeeId: string,
  roleId: string,
  over: Partial<CostAssignment> = {},
): CostAssignment => ({
  id,
  employeeId,
  contractor: false,
  roleId,
  validFrom: DEC,
  validTo: null,
  ...over,
});
const salary = (over: Partial<StoredCost> = {}) =>
  cost({
    kind: 'SALARY',
    periodId: null,
    amount: '300000.00',
    plannedProjects: 5,
    ...over,
  });

/** Проект А из ТЗ 3.4–3.5 §7. */
const partner = cost({
  id: 'partner',
  kind: 'MANUAL',
  employeeId: 'studio',
  contractor: true,
  assignmentId: 'a-studio',
  amount: '45000.00',
});
const A: ProjectCostData = {
  periods: [PERIOD],
  assignments: [
    member('a-smm', 'smm', 'SMM'),
    member('a-cut', 'cut', 'CUT'),
    member('a-studio', 'studio', 'STUDIO', { contractor: true }),
  ],
  costs: [
    cost({ assignmentId: 'a-smm', amount: '70000.00' }),
    ...['3500.00', '5500.00', '5500.00', '7500.00'].map((amount, i) =>
      cost({
        kind: 'PER_UNIT',
        employeeId: 'cut',
        assignmentId: 'a-cut',
        acceptanceId: `t${String(i)}`,
        status: 'DRAFT',
        amount,
      }),
    ),
    partner,
    cost({
      kind: 'ADJUSTMENT',
      employeeId: 'studio',
      contractor: true,
      assignmentId: 'a-studio',
      amount: '-5000.00',
      adjusts: partner,
    }),
  ],
  salaries: [salary()],
  missing: [],
  adminSalaries: new Map(),
};
const PLAN = {
  calculationId: 'calc',
  parameterSetId: 'set',
  checkAmount: '900000.00',
  fotTotal: '182000.00',
  taxAmount: '27000.00',
  adminShare: '309375.00',
  margin: '381625.00',
  marginPct: '0.4240277778',
  profile: PROFILE,
};
const PLAN_LINES = [
  { roleId: 'SMM', contractor: false, total: '130000' },
  { roleId: 'CUT', contractor: false, total: '12000' },
  { roleId: 'STUDIO', contractor: true, total: '40000' },
];
const economics = (
  data: ProjectCostData,
  checkKzt: string | null = '900000',
  profile: typeof PROFILE | null = PROFILE,
  period = PERIOD,
) =>
  productionEconomics({
    checkKzt,
    profile,
    costs: productionCosts(period, data),
  });

describe('Production: затраты и экономика периода (ТЗ 3.4)', () => {
  it('проект А: факт, план и отклонение по каждой статье', () => {
    const { values, complete } = economics(A);
    expect(complete).toBe(true);
    expect(values).toMatchObject({
      check: '900000.00',
      fot: '152000.00',
      contractors: '40000.00',
      team: '192000.00',
      teamConfirmed: '170000.00',
      teamPreliminary: '22000.00',
      tax: '27000.00',
      admin: '309375.00',
      cost: '528375.00',
      margin: '371625.00',
      marginPct: '0.4129166667',
    });
    const plan = productionPlan(PLAN, PLAN_LINES);
    expect(plan).toMatchObject({
      fot: '142000.00',
      contractors: '40000.00',
      team: '182000.00',
      cost: '518375.00',
    });
    expect(productionDeviation(plan, values)).toEqual({
      check: '0.00',
      fot: '10000.00',
      contractors: '0.00',
      team: '10000.00',
      tax: '0.00',
      admin: '0.00',
      cost: '10000.00',
      margin: '-10000.00',
      marginPct: '-1.11',
    });
  });

  it('причина отклонения — монтаж: план 12 000, факт 22 000', () => {
    const [first, ...rest] = compareRoles(
      PLAN_LINES,
      productionCosts(PERIOD, A),
    );
    expect(first).toEqual({
      roleId: 'CUT',
      plan: '12000.00',
      fact: '22000.00',
      deviation: '10000.00',
    });
    expect(rest.map((r) => r.deviation)).toEqual(['0.00', '0.00']);
  });

  it('прежняя модель: 1 800 000 / 802 500 → 1 475 250, 324 750, 18,04 %', () => {
    const { values } = economics(
      { ...A, salaries: [], costs: [cost({ amount: '802500.00' })] },
      '1800000',
    );
    expect(values).toMatchObject({
      tax: '54000.00',
      admin: '618750.00',
      cost: '1475250.00',
      margin: '324750.00',
      marginPct: '0.1804166667',
    });
  });

  it('план без получателей: известна только стоимость команды', () => {
    const plan = productionPlan(
      PLAN,
      PLAN_LINES.map((l) => ({ ...l, contractor: null })),
    );
    expect(plan).toMatchObject({
      fot: null,
      contractors: null,
      team: '182000.00',
    });
    expect(productionDeviation(plan, economics(A).values)).toMatchObject({
      fot: null,
      contractors: null,
      team: '10000.00',
      margin: '-10000.00',
    });
  });

  it('вторая роль и второе назначение не дают второй доли оклада', () => {
    const again = {
      ...A,
      assignments: [...A.assignments, member('a-two', 'smm', 'TARGET')],
    };
    expect(economics(again).values).toEqual(economics(A).values);
  });

  it('подтверждение меняет только статус, общая сумма прежняя', () => {
    const approved = {
      ...A,
      costs: A.costs.map((c) => ({ ...c, status: 'APPROVED' as const })),
    };
    expect(economics(approved).values).toMatchObject({
      team: '192000.00',
      teamConfirmed: '192000.00',
      teamPreliminary: '0.00',
    });
  });

  it('перенос 54 000 + 36 000 = 90 000; поздняя поправка +5 000 → 95 000', () => {
    const period = { id: 'p1', startsOn: '2026-11-18', endsOn: '2026-12-17' };
    const november = cost({ month: '2026-11-01', amount: '54000.00' });
    const data: ProjectCostData = {
      ...A,
      periods: [period],
      assignments: [],
      salaries: [],
      costs: [november, cost({ amount: '36000.00' })],
    };
    const before = productionCosts(period, data);
    expect(economics(data, '900000', PROFILE, period).values.team).toBe(
      '90000.00',
    );
    expect(costsByMonth(before).map((m) => [m.month, m.fot])).toEqual([
      ['2026-11-01', '54000.00'],
      ['2026-12-01', '36000.00'],
    ]);
    expect(lateAdjustments(before)).toBeNull();
    const after = productionCosts(period, {
      ...data,
      costs: [
        ...data.costs,
        cost({
          kind: 'ADJUSTMENT',
          status: 'DRAFT',
          month: '2027-01-01',
          amount: '5000.00',
          adjusts: november,
        }),
      ],
    });
    // Поправка относится к ноябрьской работе, хотя начислена в январе
    expect(costsByMonth(after)[0]).toEqual({
      month: '2026-11-01',
      fot: '59000.00',
      contractors: '0.00',
      confirmed: '54000.00',
      preliminary: '5000.00',
    });
    expect(lateAdjustments(after)).toMatchObject({
      amount: '5000.00',
      marginEffect: '-5000.00',
    });
  });

  it('два периода в месяце: ставка делится по отрезкам, оклад — не делится', () => {
    const first = { id: 'p1', startsOn: '2026-11-20', endsOn: '2026-12-19' };
    const second = { id: 'p2', startsOn: '2026-12-20', endsOn: '2027-01-19' };
    const data: ProjectCostData = {
      ...A,
      periods: [first, second],
      assignments: [member('a-smm', 'smm', 'SMM', { validFrom: '2026-11-20' })],
      salaries: [salary()],
      costs: [
        // 14 из 21 дня прежнего периода и 7 из 21 нового: 60 000 + 30 000
        cost({
          periodId: 'p2',
          assignmentId: 'a-smm',
          amount: '90000.00',
          slices: [
            {
              from: '2026-12-01',
              to: '2026-12-19',
              workingDays: 14,
              sliceWorkingDays: 21,
            },
            {
              from: '2026-12-20',
              to: '2026-12-31',
              workingDays: 7,
              sliceWorkingDays: 21,
            },
          ],
        }),
      ],
    };
    const [one, two] = [first, second].map((p) => productionCosts(p, data));
    const amounts = (c = one) =>
      c?.lines
        .filter((l) => l.exclusion === null)
        .map((l) => new MoneyDecimal(l.amount).toFixed(2));
    expect([amounts(one), amounts(two)]).toEqual([['60000.00'], ['30000.00']]);
    expect(one?.problems.map((p) => p.code)).toEqual([
      'SALARY_SPLIT_RULE_MISSING',
    ]);
    // Доля оклада видна на уровне проекта за месяц, но маржу периода не меняет
    expect(one?.lines.find((l) => l.exclusion === 'SHARED_MONTH')?.amount).toBe(
      '60000',
    );
    const result = economics(data, '900000', PROFILE, first);
    expect(result.values).toMatchObject({
      fot: null,
      contractors: '0.00',
      tax: '27000.00',
      margin: null,
    });
    expect(result.known.fot).toBe('60000.00');
  });

  it('поправка к строке двух периодов — причина, а не произвольный период', () => {
    const first = { id: 'p1', startsOn: '2026-11-20', endsOn: '2026-12-19' };
    const second = { id: 'p2', startsOn: '2026-12-20', endsOn: '2027-01-19' };
    const slice = (from: string, to: string) => ({
      from,
      to,
      workingDays: 7,
      sliceWorkingDays: 21,
    });
    const source = cost({
      periodId: 'p2',
      slices: [
        slice('2026-12-01', '2026-12-19'),
        slice('2026-12-20', '2026-12-31'),
      ],
    });
    const { problems } = productionCosts(first, {
      ...A,
      periods: [first, second],
      assignments: [],
      salaries: [],
      costs: [cost({ kind: 'ADJUSTMENT', amount: '1000.00', adjusts: source })],
    });
    expect(problems.map((p) => p.code)).toEqual([
      'ADJUSTMENT_PERIOD_AMBIGUOUS',
    ]);
  });

  it('оклад в адм. расходах не входит в ФОТ; часть оклада — нужна разбивка', () => {
    const full = economics({
      ...A,
      adminSalaries: new Map([['smm', '300000.00']]),
    });
    expect(full.values).toMatchObject({ fot: '92000.00' });
    expect(full.complete).toBe(true);
    const part = economics({
      ...A,
      adminSalaries: new Map([['smm', '100000.00']]),
    });
    expect(part.reasons).toEqual(['ADMIN_SALARY_SPLIT_MISSING']);
    expect(part.values).toMatchObject({ fot: null, contractors: '40000.00' });
  });

  it('пропуски блокируют только зависимые показатели', () => {
    const noBase = economics({
      ...A,
      salaries: [salary({ plannedProjects: null })],
    });
    expect(noBase.reasons).toEqual(['SALARY_BASE_MISSING']);
    expect(noBase.values).toMatchObject({
      fot: null,
      contractors: '40000.00',
      tax: '27000.00',
      admin: '309375.00',
      margin: null,
    });
    const noRevenue = economics(A, '900000', {
      ...PROFILE,
      avgAgencyCheck: '0',
    });
    expect(noRevenue.reasons).toEqual(['ADMIN_BASE_MISSING']);
    expect(noRevenue.values).toMatchObject({
      team: '192000.00',
      tax: '27000.00',
      admin: null,
      margin: null,
    });
    expect(economics(A, null, null).reasons).toEqual([
      'CHECK_MISSING',
      'PARAMETERS_MISSING',
    ]);
  });

  it('месяц без начислений — «не рассчитан», а не нулевой расход', () => {
    const { problems } = productionCosts(PERIOD, {
      ...A,
      missing: [
        {
          kind: 'SALARY',
          month: DEC,
          employeeId: 'cut',
          assignmentId: null,
        },
        // Чужой сотрудник и месяц вне периода причиной не становятся
        {
          kind: 'SALARY',
          month: DEC,
          employeeId: 'other',
          assignmentId: null,
        },
        {
          kind: 'SALARY',
          month: '2027-01-01',
          employeeId: 'cut',
          assignmentId: null,
        },
      ],
    });
    expect(problems).toEqual([
      {
        code: 'MONTH_NOT_CALCULATED',
        article: 'FOT',
        month: DEC,
        employeeId: 'cut',
      },
    ]);
  });

  it('премия показана отдельно; строка без периода делает разбивку неполной', () => {
    const bonus = productionCosts(PERIOD, {
      ...A,
      costs: [...A.costs, cost({ kind: 'BONUS', amount: '50000.00' })],
    });
    expect(separateBonuses(bonus)).toBe('50000.00');
    expect(bonus.problems).toEqual([]);
    const lost = productionCosts(PERIOD, {
      ...A,
      costs: [...A.costs, cost({ periodId: null, amount: '7000.00' })],
    });
    expect(lost.problems.map((p) => p.code)).toEqual(['PERIOD_UNKNOWN']);
  });

  it('нет ни одной строки — «Нет данных», а начисленный 0 ₸ — это ноль', () => {
    const none = economics({ ...A, costs: [], salaries: [] });
    expect(none.reasons).toEqual(['COSTS_MISSING']);
    expect(none.values).toMatchObject({ fot: null, contractors: null });
    const zero = economics({ ...A, costs: [cost()], salaries: [] });
    expect(zero.values).toMatchObject({ fot: '0.00', contractors: '0.00' });
  });

  it('нулевой чек: маржа есть, процента нет; отрицательная маржа сохраняется', () => {
    expect(economics(A, '0').values).toMatchObject({
      margin: '-192000.00',
      marginPct: null,
    });
  });
});

const row = (
  id: string,
  over: Partial<ProductionReportRow> = {},
): ProductionReportRow => ({
  projectPeriodId: id,
  projectId: id,
  projectName: id,
  seqNo: 1,
  startsOn: DEC,
  endsOn: '2026-12-31',
  responsible: null,
  fact: economics({ ...A, costs: [], salaries: [] }, null, null).values,
  plan: null,
  deviation: null,
  complete: true,
  version: id,
  known: { fot: '0.00', contractors: '0.00' },
  bonuses: null,
  reasons: [],
  ...over,
});
const factA = economics(A).values;
const planA = productionPlan(PLAN, PLAN_LINES);
const ROWS = [
  row('А', {
    fact: factA,
    plan: planA,
    deviation: productionDeviation(planA, factA),
  }),
  // Нет плана: 300 000 − (217 875 + 9 000 + 103 125) = −30 000
  row('Б', {
    fact: economics(
      { ...A, salaries: [], costs: [cost({ amount: '217875.00' })] },
      '300000',
    ).values,
  }),
  row('В', {
    complete: false,
    fact: economics(
      {
        ...A,
        salaries: [],
        costs: [
          cost({
            status: 'NEEDS_REVIEW',
            amount: null,
            blockerCode: 'RATE_NOT_AGREED',
          }),
        ],
      },
      '200000',
    ).values,
    reasons: [
      { code: 'LINES_NEED_REVIEW', article: 'FOT', issue: 'RATE_NOT_AGREED' },
    ],
  }),
];

describe('Production: сводка трёх проектов (ТЗ 3.5 §7)', () => {
  it('чеки 1 400 000 по трём, маржа 341 625 и 28,47 % — по двум', () => {
    const { totals, comparison } = productionTotals(ROWS);
    expect(totals.check).toEqual({
      value: '1400000.00',
      included: 3,
      total: 3,
    });
    expect(totals.cost).toMatchObject({ value: '858375.00', included: 2 });
    expect(totals.margin).toMatchObject({ value: '341625.00', included: 2 });
    expect(totals.marginPct.value).toBe('0.2846875000');
    expect(comparison.margin).toEqual({
      plan: '381625.00',
      fact: '371625.00',
      deviation: '-10000.00',
      included: 1,
    });
    expect(comparison.marginPct.deviation).toBe('-1.11');
  });

  it('причина мешает только своим показателям', () => {
    const last = ROWS[2] ?? row('В');
    expect(productionReasonsFor(last, 'fot')).toHaveLength(1);
    expect(productionReasonsFor(last, 'contractors')).toEqual([]);
    expect(productionReasonsFor(last, 'margin')).toHaveLength(1);
  });

  it('у каждого показателя названы только его причины', () => {
    const none = Object.fromEntries(
      Object.keys(factA).map((key) => [key, null]),
    ) as ProductionReportRow['fact'];
    const all = row('Г', {
      complete: false,
      fact: none,
      reasons: [
        { code: 'CHECK_MISSING' },
        { code: 'PARAMETERS_MISSING' },
        { code: 'ADMIN_BASE_MISSING' },
        { code: 'SALARY_BASE_MISSING', article: 'FOT' },
        { code: 'LINES_NEED_REVIEW', article: 'CONTRACTORS' },
      ],
    });
    const codes = (metric: Parameters<typeof productionReasonsFor>[1]) =>
      productionReasonsFor(all, metric).map((r) => r.code);
    expect(codes('check')).toEqual(['CHECK_MISSING']);
    expect(codes('fot')).toEqual(['SALARY_BASE_MISSING']);
    expect(codes('contractors')).toEqual(['LINES_NEED_REVIEW']);
    const team = ['SALARY_BASE_MISSING', 'LINES_NEED_REVIEW'];
    expect(codes('team')).toEqual(team);
    expect(codes('teamConfirmed')).toEqual(team);
    expect(codes('teamPreliminary')).toEqual(team);
    expect(codes('tax')).toEqual(['CHECK_MISSING', 'PARAMETERS_MISSING']);
    expect(codes('admin')).toEqual([
      'CHECK_MISSING',
      'PARAMETERS_MISSING',
      'ADMIN_BASE_MISSING',
    ]);
    // Себестоимость и маржа складываются из всего: им мешает любая причина
    expect(codes('cost')).toHaveLength(5);
    expect(codes('marginPct')).toHaveLength(5);
  });

  it('состав показателя: исключённый период назван вместе с причиной', () => {
    const parts = productionComposition(ROWS, 'margin');
    expect(parts.map((p) => p.included)).toEqual([true, true, false]);
    expect(parts.map((p) => p.reasons.length)).toEqual([0, 0, 1]);
    expect(productionComposition(ROWS, 'check').every((p) => p.included)).toBe(
      true,
    );
  });

  it('отбор и порядок: ниже плана, отрицательная маржа, отклонение', () => {
    const ids = (rows: readonly ProductionReportRow[]) =>
      rows.map((r) => r.projectPeriodId);
    expect(ids(filterPeriods(ROWS, { belowPlan: true }))).toEqual(['А']);
    expect(ids(filterPeriods(ROWS, { negativeMargin: true }))).toEqual(['Б']);
    expect(ids(sortPeriods(ROWS, 'margin', 'asc'))).toEqual(['Б', 'А', 'В']);
    expect(ids(sortPeriods(ROWS, 'marginDeviation', 'asc'))[0]).toBe('А');
  });
});
