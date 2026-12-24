import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  ProductionMetricResponse,
  ProductionReportRowResponse,
  ProductionReportSummaryResponse,
  paths,
} from '../../shared/api/schema';
import { file, loadReport } from '../adwave-report/api';
import type { Economics } from '../project-economics/api';

export type Production = NonNullable<Economics['production']>;
export type Summary = ProductionReportSummaryResponse;
export type Row = ProductionReportRowResponse;
export type Metric = ProductionMetricResponse['metric'];
export type PlanMetric = keyof Summary['comparison'];
export type Reason = Row['reasons'][number];
type RowsQuery = NonNullable<
  paths['/api/v1/analytics/production-finance/projects']['get']['parameters']['query']
>;
export type Filter = Omit<
  RowsQuery,
  'sort' | 'order' | 'page' | 'limit' | 'version'
>;
export type Sort = Pick<RowsQuery, 'sort' | 'order'>;

/** Сводный отчёт Production (ТЗ 3.5): всё считает сервер, экран только показывает. */
export const productionApi = {
  key: ['production-report'] as const,
  report: (
    filter: Filter,
    sort: Sort,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    loadReport(
      () =>
        unwrap(
          api.GET('/api/v1/analytics/production-finance/projects/summary', {
            params: { query: filter },
            signal,
          }),
        ),
      (version, request) =>
        unwrap(
          api.GET('/api/v1/analytics/production-finance/projects', {
            params: { query: { ...filter, ...sort, ...request, version } },
            signal,
          }),
        ),
      page,
    ),
  metric: (
    metric: Metric,
    filter: Filter,
    version: string,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET(
        '/api/v1/analytics/production-finance/projects/metrics/{metric}',
        {
          params: { path: { metric }, query: { ...filter, version } },
          signal,
        },
      ),
    ),
  export: async (filter: Filter, sort: Sort, version: string) =>
    file(
      (
        await api.GET('/api/v1/analytics/production-finance/projects/export', {
          params: { query: { ...filter, ...sort, version } },
          parseAs: 'blob',
        })
      ).data,
    ),
};
