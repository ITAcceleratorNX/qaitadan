import type Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import type { BusinessDate } from '../../../../platform/time/business-date';

/** Показатели вкладки «Экономика проектов» (ТЗ 2.7 §3). */
export const PROJECT_METRICS = [
  'check',
  'fot',
  'fotConfirmed',
  'fotPreliminary',
  'tax',
  'admin',
  'cost',
  'margin',
  'marginPct',
] as const;
export type ProjectMetric = (typeof PROJECT_METRICS)[number];

/** Показатели с планом: у плана ФОТ не делится на подтверждённый и предварительный. */
export const PLAN_METRICS = [
  'check',
  'fot',
  'tax',
  'admin',
  'cost',
  'margin',
  'marginPct',
] as const;
export type PlanMetric = (typeof PLAN_METRICS)[number];

export const PROJECT_SORTS = [
  'project',
  'startsOn',
  'check',
  'fot',
  'cost',
  'margin',
  'marginPct',
  'marginDeviation',
] as const;
export type ProjectSort = (typeof PROJECT_SORTS)[number];

export interface ReportReason {
  readonly code: string;
  readonly month?: BusinessDate;
  /** Код пропуска расчёта 2.2 */
  readonly issue?: string;
}

type Values<K extends string> = Readonly<Record<K, string | null>>;

/** Один проект и один договорный период: чек периода входит в отчёт ровно один раз. */
export interface ProjectReportRow {
  readonly projectPeriodId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly seqNo: number;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
  readonly responsible: { readonly id: string; readonly name: string } | null;
  /** null — не рассчитано; причины — в `reasons` */
  readonly fact: Values<ProjectMetric>;
  readonly plan: Values<PlanMetric> | null;
  /** Факт − план; маржинальность — в процентных пунктах */
  readonly deviation: Values<PlanMetric> | null;
  readonly complete: boolean;
  /** Известная часть ФОТ, когда посчитано не всё */
  readonly fotKnown: string;
  readonly refund: string | null;
  readonly reasons: readonly ReportReason[];
}

export interface ProjectReportFilter {
  readonly projectId?: string;
  readonly responsibleUserId?: string;
  readonly completeness?: 'COMPLETE' | 'INCOMPLETE';
  readonly negativeMargin?: boolean;
  readonly belowPlan?: boolean;
}

export interface MetricTotal {
  /** null — ни одного известного значения или нулевая база процента */
  readonly value: string | null;
  readonly included: number;
  readonly total: number;
}
export interface MetricComparison {
  readonly plan: string | null;
  readonly fact: string | null;
  readonly deviation: string | null;
  readonly included: number;
}

const zero = () => new MoneyDecimal(0);
const sum = (values: readonly (string | null)[]) =>
  values.reduce<Decimal>((s, v) => s.plus(v ?? 0), zero());
const ratio = (margin: Decimal, check: Decimal) =>
  check.gt(0) ? margin.div(check) : null;
const negative = (value: string | null | undefined) =>
  value != null && new MoneyDecimal(value).lt(0);

export const factMinusPlan = (fact: string | null, plan: string | null) =>
  fact === null || plan === null
    ? null
    : new MoneyDecimal(fact).minus(plan).toFixed(2);

export function filterProjects(
  rows: readonly ProjectReportRow[],
  f: ProjectReportFilter,
) {
  return rows.filter(
    (r) =>
      (!f.projectId || r.projectId === f.projectId) &&
      (!f.responsibleUserId || r.responsible?.id === f.responsibleUserId) &&
      (!f.completeness || r.complete === (f.completeness === 'COMPLETE')) &&
      (!f.negativeMargin || negative(r.fact.margin)) &&
      (!f.belowPlan || negative(r.deviation?.margin)),
  );
}

/** Неизвестные значения всегда в конце, при равенстве — по ID. */
export function sortProjects(
  rows: readonly ProjectReportRow[],
  sort: ProjectSort,
  order: 'asc' | 'desc',
) {
  const sign = order === 'asc' ? 1 : -1;
  const compare = (a: ProjectReportRow, b: ProjectReportRow) => {
    if (sort === 'project')
      return sign * a.projectName.localeCompare(b.projectName, 'ru');
    if (sort === 'startsOn') return sign * a.startsOn.localeCompare(b.startsOn);
    const value = (r: ProjectReportRow) =>
      sort === 'marginDeviation' ? (r.deviation?.margin ?? null) : r.fact[sort];
    const [x, y] = [value(a), value(b)];
    if (x === null) return y === null ? 0 : 1;
    if (y === null) return -1;
    return sign * new MoneyDecimal(x).comparedTo(y);
  };
  return [...rows].sort(
    (a, b) =>
      compare(a, b) || a.projectPeriodId.localeCompare(b.projectPeriodId),
  );
}

/** Входит ли период в показатель. Процент с нулевым чеком не считается. */
const known = (row: ProjectReportRow, metric: ProjectMetric) =>
  metric === 'marginPct'
    ? row.fact.margin !== null && row.fact.check !== null
    : row.fact[metric] !== null;

const PARTS_OF_CHECK = new Set([
  'CHECK_MISSING',
  'PARAMETERS_MISSING',
  'ADMIN_BASE_MISSING',
]);
/** Причины, которые мешают именно этому показателю: налог, например, известен без ФОТ. */
export function reasonsFor(row: ProjectReportRow, metric: ProjectMetric) {
  if (known(row, metric)) return [];
  const only = (codes: readonly string[]) =>
    row.reasons.filter((r) => codes.includes(r.code));
  switch (metric) {
    case 'check':
      return only(['CHECK_MISSING']);
    case 'fot':
    case 'fotConfirmed':
    case 'fotPreliminary':
      return row.reasons.filter((r) => !PARTS_OF_CHECK.has(r.code));
    case 'tax':
      return only(['CHECK_MISSING', 'PARAMETERS_MISSING']);
    case 'admin':
      return only([...PARTS_OF_CHECK]);
    default:
      return row.reasons;
  }
}

/** Вошедшие и исключённые периоды показателя: числитель и знаменатель одного состава. */
export function metricComposition(
  rows: readonly ProjectReportRow[],
  metric: ProjectMetric,
) {
  return rows.map((row) => ({
    row,
    included: known(row, metric),
    reasons: reasonsFor(row, metric),
  }));
}

export function projectTotals(rows: readonly ProjectReportRow[]) {
  const totals = Object.fromEntries(
    PROJECT_METRICS.map((metric): [ProjectMetric, MetricTotal] => {
      const used = rows.filter((r) => known(r, metric));
      const value =
        metric === 'marginPct'
          ? (ratio(
              sum(used.map((r) => r.fact.margin)),
              sum(used.map((r) => r.fact.check)),
            )?.toFixed(10) ?? null)
          : used.length
            ? sum(used.map((r) => r.fact[metric])).toFixed(2)
            : null;
      return [metric, { value, included: used.length, total: rows.length }];
    }),
  ) as Record<ProjectMetric, MetricTotal>;
  const comparison = Object.fromEntries(
    PLAN_METRICS.map((metric): [PlanMetric, MetricComparison] => [
      metric,
      compareWithPlan(rows, metric),
    ]),
  ) as Record<PlanMetric, MetricComparison>;
  return {
    periods: rows.length,
    incomplete: rows.filter((r) => !r.complete).length,
    totals,
    comparison,
  };
}

/** Только пары, где известны обе стороны; план без факта и факт без плана не смешиваются. */
function compareWithPlan(
  rows: readonly ProjectReportRow[],
  metric: PlanMetric,
): MetricComparison {
  const pairs = rows.flatMap((r) => {
    if (!r.plan || !known(r, metric)) return [];
    if (metric === 'marginPct')
      return r.plan.margin === null || r.plan.check === null
        ? []
        : [{ plan: r.plan, fact: r.fact }];
    return r.plan[metric] === null ? [] : [{ plan: r.plan, fact: r.fact }];
  });
  const none = { plan: null, fact: null, deviation: null, included: 0 };
  if (pairs.length === 0) return none;
  const total = (side: 'plan' | 'fact', key: PlanMetric) =>
    sum(pairs.map((p) => p[side][key]));
  if (metric !== 'marginPct') {
    const [plan, fact] = [total('plan', metric), total('fact', metric)];
    return {
      plan: plan.toFixed(2),
      fact: fact.toFixed(2),
      deviation: fact.minus(plan).toFixed(2),
      included: pairs.length,
    };
  }
  const plan = ratio(total('plan', 'margin'), total('plan', 'check'));
  const fact = ratio(total('fact', 'margin'), total('fact', 'check'));
  return {
    plan: plan?.toFixed(10) ?? null,
    fact: fact?.toFixed(10) ?? null,
    deviation: plan && fact ? fact.minus(plan).times(100).toFixed(2) : null,
    included: pairs.length,
  };
}
