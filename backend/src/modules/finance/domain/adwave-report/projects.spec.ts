import {
  factMinusPlan,
  filterProjects,
  metricComposition,
  projectTotals,
  reasonsFor,
  sortProjects,
  type ProjectReportRow,
} from './index';

const empty = {
  check: null,
  fot: null,
  fotConfirmed: null,
  fotPreliminary: null,
  tax: null,
  admin: null,
  cost: null,
  margin: null,
  marginPct: null,
};
const row = (
  id: string,
  over: Partial<ProjectReportRow> = {},
): ProjectReportRow => ({
  projectPeriodId: id,
  projectId: `project-${id}`,
  projectName: id,
  seqNo: 1,
  startsOn: '2026-12-01',
  endsOn: '2026-12-31',
  responsible: null,
  fact: empty,
  plan: null,
  deviation: null,
  complete: true,
  fotKnown: '0.00',
  refund: null,
  reasons: [],
  ...over,
});

/** Контрольный пример ТЗ 2.7 §7: А — с планом, Б — без плана, В — без ставки. */
const A = row('А', {
  fact: {
    check: '1800000.00',
    fot: '808500.00',
    fotConfirmed: '700000.00',
    fotPreliminary: '108500.00',
    tax: '54000.00',
    admin: '618750.00',
    cost: '1481250.00',
    margin: '318750.00',
    marginPct: '0.1770833333',
  },
  plan: {
    check: '1800000.00',
    fot: '802500.00',
    tax: '54000.00',
    admin: '618750.00',
    cost: '1475250.00',
    margin: '324750.00',
    marginPct: '0.1804166667',
  },
  deviation: {
    check: '0.00',
    fot: '6000.00',
    tax: '0.00',
    admin: '0.00',
    cost: '6000.00',
    margin: '-6000.00',
    marginPct: '-0.33',
  },
});
const B = row('Б', {
  fact: {
    ...empty,
    check: '600000.00',
    cost: '630000.00',
    margin: '-30000.00',
    marginPct: '-0.05',
  },
});
const C = row('В', {
  complete: false,
  fact: { ...empty, check: '300000.00', tax: '9000.00' },
  reasons: [{ code: 'LINES_NEED_REVIEW', issue: 'RATE_MISSING' }],
});
const ALL = [A, B, C];

describe('Отчёт AdWave: экономика проектов (ТЗ 2.7 §3, §7)', () => {
  it('чеки — по трём периодам, маржа и маржинальность — по двум', () => {
    const { totals, periods, incomplete } = projectTotals(ALL);
    expect({ periods, incomplete }).toEqual({ periods: 3, incomplete: 1 });
    expect(totals.check).toEqual({
      value: '2700000.00',
      included: 3,
      total: 3,
    });
    expect(totals.cost.value).toBe('2111250.00');
    expect(totals.margin).toEqual({
      value: '288750.00',
      included: 2,
      total: 3,
    });
    // 288 750 / 2 400 000, а не среднее 17,71 % и −5 %
    expect(totals.marginPct.value).toMatch(/^0\.1203/);
    expect(totals.marginPct.included).toBe(2);
  });

  it('с планом сравнивается только А: −6 000 ₸ и −0,33 п. п.', () => {
    const { comparison } = projectTotals(ALL);
    expect(comparison.margin).toEqual({
      plan: '324750.00',
      fact: '318750.00',
      deviation: '-6000.00',
      included: 1,
    });
    expect(comparison.fot.deviation).toBe('6000.00');
    expect(comparison.marginPct).toMatchObject({
      deviation: '-0.33',
      included: 1,
    });
  });

  it('нет сопоставимых пар — пусто, а не ноль; нулевой план допустим', () => {
    expect(projectTotals([B, C]).comparison.margin).toEqual({
      plan: null,
      fact: null,
      deviation: null,
      included: 0,
    });
    const zeroPlan = row('0', {
      fact: { ...A.fact },
      plan: { ...A.fact, check: '0.00', margin: '0.00' },
    });
    const { comparison } = projectTotals([zeroPlan]);
    expect(comparison.margin.deviation).toBe('318750.00');
    expect(comparison.marginPct).toMatchObject({
      plan: null,
      deviation: null,
    });
    expect(factMinusPlan('5', null)).toBeNull();
  });

  it('нулевые чеки: процент не выводится; неизвестное — не 0', () => {
    const zero = row('0', {
      fact: { ...empty, check: '0.00', margin: '0.00' },
    });
    expect(projectTotals([zero]).totals.marginPct.value).toBeNull();
    expect(projectTotals([zero]).totals.margin.value).toBe('0.00');
    expect(projectTotals([C]).totals.margin.value).toBeNull();
    expect(projectTotals([]).totals.check).toEqual({
      value: null,
      included: 0,
      total: 0,
    });
  });

  it('состав показателя: исключённый период назван вместе с причиной', () => {
    const parts = metricComposition(ALL, 'margin');
    expect(parts.map((p) => p.included)).toEqual([true, true, false]);
    expect(parts[2]?.reasons).toEqual(C.reasons);
    // Налог известен без ФОТ: причина ставки его не касается
    expect(reasonsFor(C, 'tax')).toEqual([]);
    expect(reasonsFor(C, 'check')).toEqual([]);
  });

  it('у каждого показателя названы только его причины', () => {
    const all = row('Г', {
      complete: false,
      reasons: [
        'CHECK_MISSING',
        'PARAMETERS_MISSING',
        'ADMIN_BASE_MISSING',
        'RATE_MISSING',
      ].map((code) => ({ code })) as unknown as ProjectReportRow['reasons'],
    });
    const codes = (metric: Parameters<typeof reasonsFor>[1]) =>
      reasonsFor(all, metric).map((r) => r.code);
    expect(codes('check')).toEqual(['CHECK_MISSING']);
    expect(codes('fot')).toEqual(['RATE_MISSING']);
    expect(codes('fotConfirmed')).toEqual(['RATE_MISSING']);
    expect(codes('tax')).toEqual(['CHECK_MISSING', 'PARAMETERS_MISSING']);
    expect(codes('admin')).toHaveLength(3);
    expect(codes('margin')).toHaveLength(4);
  });

  it('быстрый отбор и сортировка: пустые в конце, равные — по ID', () => {
    const ids = (rows: readonly ProjectReportRow[]) =>
      rows.map((r) => r.projectPeriodId).join('');
    expect(ids(filterProjects(ALL, { negativeMargin: true }))).toBe('Б');
    expect(ids(filterProjects(ALL, { belowPlan: true }))).toBe('А');
    expect(ids(filterProjects(ALL, { completeness: 'INCOMPLETE' }))).toBe('В');
    expect(ids(sortProjects(ALL, 'margin', 'asc'))).toBe('БАВ');
    expect(ids(sortProjects(ALL, 'margin', 'desc'))).toBe('АБВ');
    expect(ids(sortProjects(ALL, 'marginDeviation', 'asc'))).toBe('АБВ');
    expect(ids(sortProjects([C, B, A], 'startsOn', 'desc'))).toBe('АБВ');
  });
});
