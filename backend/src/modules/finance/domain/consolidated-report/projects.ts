import { MoneyDecimal } from '../../../../platform/money/money';
import {
  composition,
  isKnown,
  periodTotals,
  type MetricComparison,
  type MetricTotal,
  type PeriodReportRow,
  type Values,
} from '../period-report';
import { reasonsFor, type ProjectReportRow } from '../adwave-report';
import {
  productionReasonsFor,
  type ProductionReason,
  type ProductionReportRow,
} from '../production-economics';

/** Кто считает направление: расчёт AdWave 2.2–2.6 или Production 3.2–3.4. */
export const DIRECTION_KINDS = ['ADWAVE', 'PRODUCTION'] as const;
export type DirectionKind = (typeof DIRECTION_KINDS)[number];
export interface ReportDirection {
  readonly id: string;
  readonly name: string;
  readonly kind: DirectionKind;
}

/** Общие показатели двух отчётов (ТЗ 4.1 §3). Подряд отдельной статьёй ведёт только Production. */
export const CONSOLIDATED_METRICS = [
  'check',
  'fot',
  'contractors',
  'tax',
  'admin',
  'cost',
  'margin',
  'marginPct',
] as const;
export type ConsolidatedMetric = (typeof CONSOLIDATED_METRICS)[number];

export const CONSOLIDATED_SORTS = [
  'project',
  'startsOn',
  'check',
  'fot',
  'contractors',
  'cost',
  'margin',
  'marginPct',
  'costDeviation',
  'marginDeviation',
  'marginPctDeviation',
] as const;
export type ConsolidatedSort = (typeof CONSOLIDATED_SORTS)[number];

export type ConsolidatedReason = ProductionReason;
/** Один договорный период заявлен в двух направлениях: чей чек, неизвестно. */
export const PERIOD_CONFLICT = 'PERIOD_IN_TWO_DIRECTIONS';

type MetricValues = Values<ConsolidatedMetric>;
export interface ConsolidatedRow extends PeriodReportRow<
  ConsolidatedMetric,
  ConsolidatedMetric,
  ConsolidatedReason
> {
  readonly direction: ReportDirection;
  /** Возврат клиенту (AdWave): показан отдельно, из чека не вычитается */
  readonly refund: string | null;
  /** Премии и комиссии (Production): в расходы не входят */
  readonly bonuses: string | null;
}
/** Строка вместе с причинами по каждому показателю: их знает отчёт направления. */
export interface ConsolidatedEntry {
  readonly row: ConsolidatedRow;
  readonly gaps: Readonly<
    Record<ConsolidatedMetric, readonly ConsolidatedReason[]>
  >;
}

const pick = (values: Readonly<Partial<MetricValues>>): MetricValues =>
  Object.fromEntries(
    CONSOLIDATED_METRICS.map((m) => [m, values[m] ?? null]),
  ) as MetricValues;
const gapsOf = (
  of: (metric: ConsolidatedMetric) => readonly ConsolidatedReason[],
) =>
  Object.fromEntries(
    CONSOLIDATED_METRICS.map((m) => [m, of(m)]),
  ) as ConsolidatedEntry['gaps'];

const common = (
  row: ProjectReportRow | ProductionReportRow,
  direction: ReportDirection,
) => ({
  projectPeriodId: row.projectPeriodId,
  projectId: row.projectId,
  projectName: row.projectName,
  seqNo: row.seqNo,
  startsOn: row.startsOn,
  endsOn: row.endsOn,
  responsible: row.responsible,
  fact: pick(row.fact),
  plan: row.plan && pick(row.plan),
  deviation: row.deviation && pick(row.deviation),
  complete: row.complete,
  reasons: row.reasons,
  direction,
});

export const adwaveEntry = (
  row: ProjectReportRow,
  direction: ReportDirection,
): ConsolidatedEntry => ({
  row: { ...common(row, direction), refund: row.refund, bonuses: null },
  gaps: gapsOf((m) => (m === 'contractors' ? [] : reasonsFor(row, m))),
});

export const productionEntry = (
  row: ProductionReportRow,
  direction: ReportDirection,
): ConsolidatedEntry => ({
  row: { ...common(row, direction), refund: null, bonuses: row.bonuses },
  gaps: gapsOf((m) => productionReasonsFor(row, m)),
});

/** Ведёт ли направление такую статью: иначе её отсутствие — не пропуск данных. */
export const hasMetric = (
  { direction }: Pick<ConsolidatedRow, 'direction'>,
  metric: ConsolidatedMetric,
) => metric !== 'contractors' || direction.kind === 'PRODUCTION';

/**
 * Строки двух направлений вместе (ТЗ 4.1 §2). Период узнаётся по ID, а не по названию: повтор
 * внутри направления чек не удваивает. Если один период заявили оба направления, его суммы не
 * входят ни в один итог, пока не решено, чей это договор.
 */
export function mergeEntries(
  entries: readonly ConsolidatedEntry[],
): ConsolidatedEntry[] {
  const unique = new Map<string, ConsolidatedEntry>();
  const owners = new Map<string, Set<string>>();
  for (const entry of entries) {
    const { projectPeriodId: id, direction } = entry.row;
    unique.set(`${id}/${direction.id}`, entry);
    owners.set(id, (owners.get(id) ?? new Set<string>()).add(direction.id));
  }
  return [...unique.values()].map((entry) =>
    (owners.get(entry.row.projectPeriodId)?.size ?? 0) > 1
      ? conflicting(entry)
      : entry,
  );
}

function conflicting({ row }: ConsolidatedEntry): ConsolidatedEntry {
  const reasons = [{ code: PERIOD_CONFLICT }];
  return {
    row: {
      ...row,
      fact: pick({}),
      plan: null,
      deviation: null,
      complete: false,
      reasons,
    },
    gaps: gapsOf(() => reasons),
  };
}

export interface ConsolidatedTotals {
  readonly periods: number;
  readonly incomplete: number;
  readonly totals: Record<ConsolidatedMetric, MetricTotal>;
  readonly comparison: Record<ConsolidatedMetric, MetricComparison>;
  /** Сумма чеков тех периодов, что вошли в маржу: база маржинальности */
  readonly marginCheck: string | null;
}

const totalsOf = (rows: readonly ConsolidatedRow[]) =>
  periodTotals<ConsolidatedMetric, ConsolidatedMetric>(
    rows,
    CONSOLIDATED_METRICS,
    CONSOLIDATED_METRICS,
  );

export function consolidatedTotals(
  rows: readonly ConsolidatedRow[],
): ConsolidatedTotals {
  const all = totalsOf(rows);
  // Охват подряда — только по направлениям, где такая статья есть
  const own = totalsOf(rows.filter((r) => hasMetric(r, 'contractors')));
  const base = rows.filter((r) => isKnown<ConsolidatedMetric>(r, 'marginPct'));
  return {
    ...all,
    totals: { ...all.totals, contractors: own.totals.contractors },
    comparison: { ...all.comparison, contractors: own.comparison.contractors },
    marginCheck: base.length
      ? base
          .reduce((s, r) => s.plus(r.fact.check ?? 0), new MoneyDecimal(0))
          .toFixed(2)
      : null,
  };
}

/** Вошедшие и исключённые периоды показателя с причинами. */
export function consolidatedComposition(
  entries: readonly ConsolidatedEntry[],
  metric: ConsolidatedMetric,
) {
  const gaps = new Map(entries.map((e) => [e.row, e.gaps]));
  return composition<ConsolidatedMetric, ConsolidatedReason, ConsolidatedRow>(
    entries.map((e) => e.row).filter((r) => hasMetric(r, metric)),
    metric,
    (row, m) => gaps.get(row)?.[m] ?? [],
  );
}

export interface MetricPart {
  readonly metric: ConsolidatedMetric;
  readonly value: string | null;
  readonly plan: string | null;
  readonly deviation: string | null;
}

const COST_PARTS = ['fot', 'contractors', 'tax', 'admin'] as const;
const PARTS: Readonly<
  Partial<Record<ConsolidatedMetric, readonly ConsolidatedMetric[]>>
> = {
  cost: COST_PARTS,
  margin: ['check', ...COST_PARTS],
  marginPct: ['margin', 'check'],
};
/** Статьи, из которых сложился показатель: готовые суммы, а не новая формула. */
export const metricParts = (
  row: ConsolidatedRow,
  metric: ConsolidatedMetric,
): MetricPart[] =>
  (PARTS[metric] ?? [])
    .filter((m) => hasMetric(row, m))
    .map((m) => ({
      metric: m,
      value: row.fact[m],
      plan: row.plan?.[m] ?? null,
      deviation: row.deviation?.[m] ?? null,
    }));
