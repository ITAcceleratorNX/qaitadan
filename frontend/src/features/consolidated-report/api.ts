import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  ConsolidatedAccrualRowResponse,
  ConsolidatedAccrualsSummaryResponse,
  ConsolidatedBasisResponse,
  ConsolidatedMetricResponse,
  ConsolidatedProjectRowResponse,
  ConsolidatedProjectsSummaryResponse,
  ConsolidatedRecipientResponse,
  paths,
} from '../../shared/api/schema';
import { file, loadReport } from '../adwave-report/api';

export type ProjectsSummary = ConsolidatedProjectsSummaryResponse;
export type ProjectRow = ConsolidatedProjectRowResponse;
export type Direction = ProjectRow['direction'];
export type Metric = ConsolidatedMetricResponse['metric'];
export type Reason = ProjectRow['reasons'][number];
export type Totals = NonNullable<ProjectsSummary['total']>;
export type Basis = ConsolidatedBasisResponse;
export type AccrualsSummary = ConsolidatedAccrualsSummaryResponse;
export type PayRow = ConsolidatedAccrualRowResponse;
export type PayTotals = NonNullable<AccrualsSummary['employees']['total']>;
export type Recipient = ConsolidatedRecipientResponse;
export type RecipientType = PayRow['recipientType'];

type Query<Path extends keyof paths> = NonNullable<
  paths[Path] extends { get: { parameters: { query?: infer Q } } } ? Q : never
>;
const ROOT = '/api/v1/analytics/consolidated-finance';
export type ProjectsFilter = Query<`${typeof ROOT}/projects/summary`>;
export type AccrualsFilter = Query<`${typeof ROOT}/accruals/summary`>;
type ProjectsSort = Pick<Query<`${typeof ROOT}/projects`>, 'sort' | 'order'>;
type AccrualsSort = Pick<Query<`${typeof ROOT}/accruals`>, 'sort' | 'order'>;

/** Сводная аналитика AdWave и Production (ТЗ 4.1): всё считает сервер. */
export const consolidatedApi = {
  key: ['consolidated-report'] as const,
  projects: (
    filter: ProjectsFilter,
    sort: ProjectsSort,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    loadReport(
      () => consolidatedApi.projectsSummary(filter, signal),
      (version, request) =>
        unwrap(
          api.GET(`${ROOT}/projects`, {
            params: { query: { ...filter, ...sort, ...request, version } },
            signal,
          }),
        ),
      page,
    ),
  projectsSummary: (filter: ProjectsFilter, signal?: AbortSignal) =>
    unwrap(
      api.GET(`${ROOT}/projects/summary`, {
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
      api.GET(`${ROOT}/projects/metrics/{metric}`, {
        params: { path: { metric }, query: { ...filter, version } },
        signal,
      }),
    ),
  basis: (
    periodId: string,
    metric: Metric,
    filter: ProjectsFilter,
    version: string,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET(`${ROOT}/projects/{periodId}/metrics/{metric}`, {
        params: { path: { periodId, metric }, query: { ...filter, version } },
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
        await api.GET(`${ROOT}/projects/export`, {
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
          api.GET(`${ROOT}/accruals/summary`, {
            params: { query: filter },
            signal,
          }),
        ),
      (version, request) =>
        consolidatedApi.recipients(
          'EMPLOYEE',
          filter,
          sort,
          request,
          version,
          signal,
        ),
      page,
    ),
  recipients: (
    group: RecipientType,
    filter: AccrualsFilter,
    sort: AccrualsSort,
    page: PageRequest,
    version: string,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET(`${ROOT}/accruals`, {
        params: { query: { ...filter, ...sort, ...page, group, version } },
        signal,
      }),
    ),
  recipient: (
    row: Pick<PayRow, 'employeeId' | 'recipientType'>,
    filter: AccrualsFilter,
    version: string,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET(`${ROOT}/accruals/{employeeId}`, {
        params: {
          path: { employeeId: row.employeeId },
          query: { ...filter, group: row.recipientType, version },
        },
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
        await api.GET(`${ROOT}/accruals/export`, {
          params: { query: { ...filter, ...sort, version } },
          parseAs: 'blob',
        })
      ).data,
    ),
};
