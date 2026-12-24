import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  ProductionCostsResponse,
  ProjectEconomicsResponse,
  paths,
} from '../../shared/api/schema';

export type Economics = ProjectEconomicsResponse;
export type Costs = ProductionCostsResponse;
export type CostsFilter = Omit<
  NonNullable<
    paths['/api/v1/finance/project-economics/{periodId}/costs']['get']['parameters']['query']
  >,
  'page' | 'limit'
>;

/** Экономика проекта (ADR-29 D7): план против расчётного факта по договорным периодам. */
export const economicsApi = {
  key: ['finance', 'project-economics'] as const,
  list: (
    filter: { directionId?: string; projectId?: string },
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/finance/project-economics', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  breakdown: (
    periodId: string,
    filter: { kind?: 'PART' | 'SALARY' | 'ADJUSTMENT' },
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/finance/project-economics/{periodId}/breakdown', {
        params: { path: { periodId }, query: { ...filter, ...page } },
        signal,
      }),
    ),
  costs: (
    periodId: string,
    filter: CostsFilter,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/finance/project-economics/{periodId}/costs', {
        params: { path: { periodId }, query: { ...filter, ...page } },
        signal,
      }),
    ),
  get: (periodId: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/project-economics/{periodId}', {
        params: { path: { periodId } },
        signal,
      }),
    ),
};
