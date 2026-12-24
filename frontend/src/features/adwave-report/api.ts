import { api, unwrap } from '../../shared/api/client';
import { ApiError } from '../../shared/api/errors';
import type { Page, PageRequest } from '../../shared/api/page';
import type {
  AccrualReportEmployeeResponse,
  AccrualReportRowResponse,
  AccrualReportSummaryResponse,
  ProjectMetricResponse,
  ProjectReportPeriodResponse,
  ProjectReportRowResponse,
  ProjectReportSummaryResponse,
  paths,
} from '../../shared/api/schema';

export type ProjectsSummary = ProjectReportSummaryResponse;
export type ProjectRow = ProjectReportRowResponse;
export type ProjectPeriod = ProjectReportPeriodResponse;
export type MetricParts = ProjectMetricResponse;
export type AccrualsSummary = AccrualReportSummaryResponse;
export type AccrualRow = AccrualReportRowResponse;
export type AccrualEmployee = AccrualReportEmployeeResponse;
export type Metric = ProjectMetricResponse['metric'];

type Query<Path extends keyof paths> = NonNullable<
  paths[Path] extends { get: { parameters: { query?: infer Q } } } ? Q : never
>;
export type ProjectsFilter =
  Query<'/api/v1/analytics/adwave-finance/projects/summary'>;
export type AccrualsFilter =
  Query<'/api/v1/analytics/adwave-finance/accruals/summary'>;
type ProjectsSort = Pick<
  Query<'/api/v1/analytics/adwave-finance/projects'>,
  'sort' | 'order'
>;
type AccrualsSort = Pick<
  Query<'/api/v1/analytics/adwave-finance/accruals'>,
  'sort' | 'order'
>;

/** Данные изменились с момента загрузки: сводку и таблицу обновляют вместе. */
export const isReportChanged = (error: unknown) =>
  error instanceof ApiError && error.code === 'FINANCE_REPORT_CHANGED';

/**
 * Сводка и страница строк одной версии. Если между двумя запросами данные успели
 * измениться, загрузка повторяется целиком: старые итоги с новыми строками не смешиваются.
 */
export async function loadReport<S extends { version: string }, R>(
  summaryOf: () => Promise<S>,
  rowsOf: (version: string, page: PageRequest) => Promise<Page<R>>,
  page: PageRequest,
): Promise<{ summary: S; rows: Page<R> }> {
  for (let attempt = 0; ; attempt += 1) {
    const summary = await summaryOf();
    try {
      const rows = await rowsOf(summary.version, page);
      const last = Math.max(1, Math.ceil(rows.meta.total / page.limit));
      if (page.page <= last) return { summary, rows };
      // Строк стало меньше: показываем последнюю страницу, а не пустую таблицу
      return {
        summary,
        rows: await rowsOf(summary.version, { ...page, page: last }),
      };
    } catch (error) {
      if (attempt > 0 || !isReportChanged(error)) throw error;
    }
  }
}

export const file = (data: Blob | undefined) => {
  if (!data) throw new Error('Пустой ответ сервера');
  return data;
};

/** Финансовый отчёт AdWave (ТЗ 2.7): всё считает сервер, экран только показывает. */
export const reportApi = {
  key: ['adwave-report'] as const,
  projects: (
    filter: ProjectsFilter,
    sort: ProjectsSort,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    loadReport(
      () => reportApi.projectsSummary(filter, signal),
      (version, request) =>
        unwrap(
          api.GET('/api/v1/analytics/adwave-finance/projects', {
            params: { query: { ...filter, ...sort, ...request, version } },
            signal,
          }),
        ),
      page,
    ),
  projectsSummary: (filter: ProjectsFilter, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/analytics/adwave-finance/projects/summary', {
        params: { query: filter },
        signal,
      }),
    ),
  metric: (
    metric: Metric,
    filter: ProjectsFilter,
    version: string,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/analytics/adwave-finance/projects/metrics/{metric}', {
        params: { path: { metric }, query: { ...filter, version } },
        signal,
      }),
    ),
  period: (
    periodId: string,
    filter: ProjectsFilter,
    version: string,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/analytics/adwave-finance/projects/{periodId}', {
        params: { path: { periodId }, query: { ...filter, version } },
        signal,
      }),
    ),
  exportProjects: async (
    filter: ProjectsFilter,
    sort: ProjectsSort,
    version: string,
  ) =>
    file(
      (
        await api.GET('/api/v1/analytics/adwave-finance/projects/export', {
          params: { query: { ...filter, ...sort, version } },
          parseAs: 'blob',
        })
      ).data,
    ),
  accruals: (
    filter: AccrualsFilter,
    sort: AccrualsSort,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    loadReport(
      () =>
        unwrap(
          api.GET('/api/v1/analytics/adwave-finance/accruals/summary', {
            params: { query: filter },
            signal,
          }),
        ),
      (version, request) =>
        unwrap(
          api.GET('/api/v1/analytics/adwave-finance/accruals', {
            params: { query: { ...filter, ...sort, ...request, version } },
            signal,
          }),
        ),
      page,
    ),
  employee: (
    employeeId: string,
    filter: AccrualsFilter,
    version: string,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/analytics/adwave-finance/accruals/{employeeId}', {
        params: { path: { employeeId }, query: { ...filter, version } },
        signal,
      }),
    ),
  exportAccruals: async (
    filter: AccrualsFilter,
    sort: AccrualsSort,
    version: string,
  ) =>
    file(
      (
        await api.GET('/api/v1/analytics/adwave-finance/accruals/export', {
          params: { query: { ...filter, ...sort, version } },
          parseAs: 'blob',
        })
      ).data,
    ),
};
