import {
  composition,
  isKnown,
  periodTotals,
  type PeriodReportRow,
} from '../period-report';
import type { BusinessDate } from '../../../../platform/time/business-date';
import { blocks, type CostArticle } from './costs';
import {
  PRODUCTION_METRICS,
  PRODUCTION_PLAN_METRICS,
  type ProductionMetric,
  type ProductionPlanMetric,
} from './economics';

export const PRODUCTION_SORTS = [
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
export type ProductionSort = (typeof PRODUCTION_SORTS)[number];

/** Причина без людей: кто именно — в расшифровке по праву на основания. */
export interface ProductionReason {
  readonly code: string;
  readonly article?: CostArticle;
  readonly month?: BusinessDate;
  readonly issue?: string;
}

export interface ProductionReportRow extends PeriodReportRow<
  ProductionMetric,
  ProductionPlanMetric,
  ProductionReason
> {
  /** Версия расчёта периода: та же, что в карточке проекта */
  readonly version: string;
  readonly known: { readonly fot: string; readonly contractors: string };
  /** Премии и комиссии: в расходы не входят, правило учёта не утверждено */
  readonly bonuses: string | null;
}

/** Причины, которые мешают именно этому показателю. */
export function productionReasonsFor(
  row: ProductionReportRow,
  metric: ProductionMetric,
): readonly ProductionReason[] {
  if (isKnown<ProductionMetric>(row, metric)) return [];
  const only = (test: (r: ProductionReason) => boolean) =>
    row.reasons.filter(test);
  const codes =
    (...list: string[]) =>
    (r: ProductionReason) =>
      list.includes(r.code);
  switch (metric) {
    case 'check':
      return only(codes('CHECK_MISSING'));
    case 'fot':
      return only((r) => blocks(r, 'FOT'));
    case 'contractors':
      return only((r) => blocks(r, 'CONTRACTORS'));
    case 'team':
    case 'teamConfirmed':
    case 'teamPreliminary':
      return only((r) => blocks(r, 'FOT') || blocks(r, 'CONTRACTORS'));
    case 'tax':
      return only(codes('CHECK_MISSING', 'PARAMETERS_MISSING'));
    case 'admin':
      return only(
        codes('CHECK_MISSING', 'PARAMETERS_MISSING', 'ADMIN_BASE_MISSING'),
      );
    default:
      return row.reasons;
  }
}

export const productionComposition = (
  rows: readonly ProductionReportRow[],
  metric: ProductionMetric,
) =>
  composition<ProductionMetric, ProductionReason, ProductionReportRow>(
    rows,
    metric,
    productionReasonsFor,
  );

export const productionTotals = (rows: readonly ProductionReportRow[]) =>
  periodTotals<ProductionMetric, ProductionPlanMetric>(
    rows,
    PRODUCTION_METRICS,
    PRODUCTION_PLAN_METRICS,
  );
