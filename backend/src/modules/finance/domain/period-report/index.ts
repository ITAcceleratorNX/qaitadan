import type Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import type { BusinessDate } from '../../../../platform/time/business-date';

/**
 * Общие правила отчётов по договорным периодам (ТЗ 2.7 §3, ТЗ 3.5): охват показателя,
 * взвешенная маржинальность, сравнение с планом на одном составе, отбор и порядок. Набор
 * показателей задаёт отчёт: у AdWave и Production он разный.
 */
type Base = 'check' | 'margin' | 'marginPct';
export type Values<K extends string> = Readonly<Record<K, string | null>>;

export interface PeriodReportReason {
  readonly code: string;
}

/** Один проект и один договорный период: чек периода входит в отчёт ровно один раз. */
export interface PeriodReportRow<
  M extends string,
  P extends string,
  R extends PeriodReportReason,
> {
  readonly projectPeriodId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly seqNo: number;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
  readonly responsible: { readonly id: string; readonly name: string } | null;
  /** null — не рассчитано; причины — в `reasons` */
  readonly fact: Values<M>;
  readonly plan: Values<P> | null;
  /** Факт − план; маржинальность — в процентных пунктах */
  readonly deviation: Values<P> | null;
  readonly complete: boolean;
  readonly reasons: readonly R[];
}
type AnyRow = PeriodReportRow<Base, Base, PeriodReportReason>;

export interface PeriodReportFilter {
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

export function filterPeriods<Row extends AnyRow>(
  rows: readonly Row[],
  f: PeriodReportFilter,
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
export function sortPeriods<Row extends AnyRow>(
  rows: readonly Row[],
  sort: string,
  order: 'asc' | 'desc',
): Row[] {
  const sign = order === 'asc' ? 1 : -1;
  const value = (r: Row): string | null => {
    const deviation = sort.endsWith('Deviation');
    const key = sort.replace(/Deviation$/, '');
    const values = (deviation ? r.deviation : r.fact) as Partial<
      Record<string, string | null>
    > | null;
    return values?.[key] ?? null;
  };
  const compare = (a: Row, b: Row) => {
    if (sort === 'project')
      return sign * a.projectName.localeCompare(b.projectName, 'ru');
    if (sort === 'startsOn') return sign * a.startsOn.localeCompare(b.startsOn);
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
export const isKnown = <M extends string>(
  row: { readonly fact: Values<M | Base> },
  metric: M,
) =>
  metric === 'marginPct'
    ? row.fact.margin !== null && row.fact.check !== null
    : row.fact[metric] !== null;

/** Вошедшие и исключённые периоды показателя: числитель и знаменатель одного состава. */
export function composition<
  M extends string,
  R extends PeriodReportReason,
  Row extends PeriodReportRow<M | Base, Base, R>,
>(
  rows: readonly Row[],
  metric: M,
  reasonsFor: (row: Row, metric: M) => readonly R[],
) {
  return rows.map((row) => ({
    row,
    included: isKnown<M>(row, metric),
    reasons: reasonsFor(row, metric),
  }));
}

export function periodTotals<M extends string, P extends M>(
  rows: readonly PeriodReportRow<M | Base, P | Base, PeriodReportReason>[],
  metrics: readonly M[],
  planMetrics: readonly P[],
) {
  const totals = Object.fromEntries(
    metrics.map((metric): [M, MetricTotal] => {
      const used = rows.filter((r) => isKnown<M>(r, metric));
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
  ) as Record<M, MetricTotal>;
  const comparison = Object.fromEntries(
    planMetrics.map((metric): [P, MetricComparison] => [
      metric,
      compareWithPlan<M, P>(rows, metric),
    ]),
  ) as Record<P, MetricComparison>;
  return {
    periods: rows.length,
    incomplete: rows.filter((r) => !r.complete).length,
    totals,
    comparison,
  };
}

/** Только пары, где известны обе стороны; план без факта и факт без плана не смешиваются. */
function compareWithPlan<M extends string, P extends M>(
  rows: readonly PeriodReportRow<M | Base, P | Base, PeriodReportReason>[],
  metric: P,
): MetricComparison {
  const pairs = rows.flatMap((r) => {
    if (!r.plan || !isKnown<M>(r, metric)) return [];
    if (metric === 'marginPct')
      return r.plan.margin === null || r.plan.check === null
        ? []
        : [{ plan: r.plan, fact: r.fact }];
    return r.plan[metric] === null ? [] : [{ plan: r.plan, fact: r.fact }];
  });
  const none = { plan: null, fact: null, deviation: null, included: 0 };
  if (pairs.length === 0) return none;
  const total = (side: 'plan' | 'fact', key: P | Base) =>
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
