import type { BusinessDate } from '../../../../platform/time/business-date';
import {
  composition,
  filterPeriods,
  isKnown,
  periodTotals,
  sortPeriods,
  type PeriodReportFilter,
  type PeriodReportRow,
} from '../period-report';

export { factMinusPlan } from '../period-report';
export type { MetricComparison, MetricTotal } from '../period-report';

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

/** Строка отчёта AdWave: возврат клиенту и известная часть ФОТ — отдельно от показателей. */
export interface ProjectReportRow extends PeriodReportRow<
  ProjectMetric,
  PlanMetric,
  ReportReason
> {
  /** Известная часть ФОТ, когда посчитано не всё */
  readonly fotKnown: string;
  readonly refund: string | null;
}
export type ProjectReportFilter = PeriodReportFilter;

export const filterProjects = (
  rows: readonly ProjectReportRow[],
  filter: ProjectReportFilter,
) => filterPeriods(rows, filter);

export const sortProjects = (
  rows: readonly ProjectReportRow[],
  sort: ProjectSort,
  order: 'asc' | 'desc',
) => sortPeriods(rows, sort, order);

const PARTS_OF_CHECK = new Set([
  'CHECK_MISSING',
  'PARAMETERS_MISSING',
  'ADMIN_BASE_MISSING',
]);
/** Причины, которые мешают именно этому показателю: налог, например, известен без ФОТ. */
export function reasonsFor(row: ProjectReportRow, metric: ProjectMetric) {
  if (isKnown<ProjectMetric>(row, metric)) return [];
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
export const metricComposition = (
  rows: readonly ProjectReportRow[],
  metric: ProjectMetric,
) =>
  composition<ProjectMetric, ReportReason, ProjectReportRow>(
    rows,
    metric,
    reasonsFor,
  );

export const projectTotals = (rows: readonly ProjectReportRow[]) =>
  periodTotals<ProjectMetric, PlanMetric>(rows, PROJECT_METRICS, PLAN_METRICS);
