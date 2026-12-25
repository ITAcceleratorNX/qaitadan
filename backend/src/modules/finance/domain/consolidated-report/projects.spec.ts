import { MoneyDecimal } from '../../../../platform/money/money';
import { sortPeriods } from '../period-report';
import {
  adwaveEntry,
  CONSOLIDATED_METRICS,
  consolidatedComposition,
  consolidatedTotals,
  mergeEntries,
  metricParts,
  PERIOD_CONFLICT,
  productionEntry,
  type ReportDirection,
} from './index';

const ADWAVE: ReportDirection = { id: 'aw', name: 'AdWave', kind: 'ADWAVE' };
const PRODUCTION: ReportDirection = {
  id: 'pr',
  name: 'Production',
  kind: 'PRODUCTION',
};
const rounded = (value: string | null) =>
  value && new MoneyDecimal(value).toFixed(4);
const money = (check: number, cost: number) => ({
  check: check.toFixed(2),
  cost: cost.toFixed(2),
  margin: (check - cost).toFixed(2),
  marginPct: ((check - cost) / check).toFixed(10),
});
const EMPTY = {
  check: null,
  fot: null,
  fotConfirmed: null,
  fotPreliminary: null,
  contractors: null,
  team: null,
  teamConfirmed: null,
  teamPreliminary: null,
  tax: null,
  admin: null,
  cost: null,
  margin: null,
  marginPct: null,
};

/** Строка с суммами «чек, расходы»; без расходов — ставка не согласована. */
const base = (
  id: string,
  check: number,
  cost: number | null,
  plan?: number,
) => ({
  projectPeriodId: id,
  projectId: `project-${id}`,
  projectName: id.slice(-1),
  seqNo: 1,
  startsOn: '2026-11-18',
  endsOn: '2026-12-17',
  responsible: null,
  fact: {
    ...EMPTY,
    ...(cost === null ? { check: check.toFixed(2) } : money(check, cost)),
  },
  plan: plan === undefined ? null : { ...EMPTY, ...money(check, plan) },
  deviation: null,
  complete: cost !== null,
  refund: null,
  reasons:
    cost === null
      ? [{ code: 'LINES_NEED_REVIEW' as const, issue: 'RATE_MISSING' }]
      : [],
});
const adwave = (...args: Parameters<typeof base>) =>
  adwaveEntry({ ...base(...args), fotKnown: '0.00' }, ADWAVE);
const production = (...args: Parameters<typeof base>) =>
  productionEntry(
    {
      ...base(...args),
      version: 'v1',
      known: { fot: '0.00', contractors: '0.00' },
      bonuses: null,
    },
    PRODUCTION,
  );

/** Контрольный пример ТЗ 4.1 §4. */
const SIX = mergeEntries([
  adwave('aw-А', 1_800_000, 1_481_250, 1_475_250),
  adwave('aw-Б', 600_000, 630_000),
  adwave('aw-В', 300_000, null),
  production('pr-А', 900_000, 528_375, 518_375),
  production('pr-Б', 300_000, 330_000),
  production('pr-В', 200_000, null),
]);
const ROWS = SIX.map((e) => e.row);
const of = (direction: ReportDirection) =>
  consolidatedTotals(ROWS.filter((r) => r.direction === direction));

describe('сводная экономика двух направлений', () => {
  it.each([
    [
      'AdWave',
      of(ADWAVE),
      '2700000.00',
      '2400000.00',
      '2111250.00',
      '288750.00',
      '0.1203',
      2,
      3,
    ],
    [
      'Production',
      of(PRODUCTION),
      '1400000.00',
      '1200000.00',
      '858375.00',
      '341625.00',
      '0.2847',
      2,
      3,
    ],
    [
      'вместе',
      consolidatedTotals(ROWS),
      '4100000.00',
      '3600000.00',
      '2969625.00',
      '630375.00',
      '0.1751',
      4,
      6,
    ],
  ])(
    '%s: чеки, база маржи, расходы, маржа и охват',
    (_, report, check, marginCheck, cost, margin, pct, included, total) => {
      expect(report.totals.check).toEqual({
        value: check,
        included: total,
        total,
      });
      expect(report.marginCheck).toBe(marginCheck);
      expect(report.totals.cost).toEqual({ value: cost, included, total });
      expect(report.totals.margin).toEqual({ value: margin, included, total });
      expect(rounded(report.totals.marginPct.value)).toBe(pct);
    },
  );

  it('план и факт — по двум одинаковым периодам, а не по всем', () => {
    const { margin, marginPct } = consolidatedTotals(ROWS).comparison;
    expect(margin).toEqual({
      plan: '706375.00',
      fact: '690375.00',
      deviation: '-16000.00',
      included: 2,
    });
    expect(rounded(marginPct.plan)).toBe('0.2616');
    expect(rounded(marginPct.fact)).toBe('0.2557');
    expect(marginPct).toMatchObject({ deviation: '-0.59', included: 2 });
  });

  it('повтор периода внутри направления чек не удваивает', () => {
    const [first] = SIX;
    const rows = mergeEntries([...SIX, ...(first ? [first] : [])]);
    expect(rows).toHaveLength(6);
  });

  it('период в двух направлениях исключён из итогов с причиной', () => {
    const rows = mergeEntries([...SIX, production('aw-А', 1_800_000, 1)]);
    const totals = consolidatedTotals(rows.map((e) => e.row));
    expect(totals.periods).toBe(7);
    expect(totals.totals.check.value).toBe('2300000.00');
    const items = consolidatedComposition(rows, 'margin').filter(
      (i) => i.row.projectPeriodId === 'aw-А',
    );
    expect(items).toHaveLength(2);
    for (const item of items)
      expect(item).toMatchObject({
        included: false,
        reasons: [{ code: PERIOD_CONFLICT }],
      });
  });

  it('подряд ведёт только Production: у AdWave это не пропуск', () => {
    expect(of(ADWAVE).totals.contractors).toEqual({
      value: null,
      included: 0,
      total: 0,
    });
    expect(consolidatedTotals(ROWS).totals.contractors.total).toBe(3);
    expect(consolidatedComposition(SIX, 'contractors')).toHaveLength(3);
    const parts = (index: number) => {
      const row = ROWS[index];
      return row ? metricParts(row, 'margin').map((p) => p.metric) : [];
    };
    expect(parts(0)).toEqual(['check', 'fot', 'tax', 'admin']);
    expect(parts(3)).toEqual(['check', 'fot', 'contractors', 'tax', 'admin']);
  });

  it('у неполного периода причина своя, у расчёта с нулём её нет', () => {
    const missing = consolidatedComposition(SIX, 'margin').filter(
      (i) => !i.included,
    );
    expect(missing.map((i) => i.row.projectPeriodId)).toEqual(['aw-В', 'pr-В']);
    for (const { reasons } of missing)
      expect(reasons).toEqual([
        { code: 'LINES_NEED_REVIEW', issue: 'RATE_MISSING' },
      ]);
  });

  it('пустая выборка: итога нет, маржинальность не делится на ноль', () => {
    const empty = consolidatedTotals([]);
    expect(empty.marginCheck).toBeNull();
    for (const metric of CONSOLIDATED_METRICS)
      expect(empty.totals[metric].value).toBeNull();
  });

  it('при равных значениях порядок задаёт ID периода', () => {
    const ids = (rows: typeof ROWS) =>
      sortPeriods(rows, 'startsOn', 'desc').map((r) => r.projectPeriodId);
    expect(ids(ROWS)).toEqual(ids([...ROWS].reverse()));
  });
});
