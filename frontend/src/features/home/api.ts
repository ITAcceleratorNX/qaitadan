import { api, unwrap } from '../../shared/api/client';
import type { AnalyticsOverviewResponse, paths } from '../../shared/api/schema';

export type Overview = AnalyticsOverviewResponse;
export type OverviewFilter = NonNullable<
  paths['/api/v1/analytics/overview']['get']['parameters']['query']
>;
export type BlockState = Overview['sales']['state'];

export const OVERVIEW_KEY = ['analytics', 'overview'] as const;

export const analyticsApi = {
  overview: (filter: OverviewFilter, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/analytics/overview', {
        params: { query: filter },
        signal,
      }),
    ),
};
