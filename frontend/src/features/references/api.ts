import { api, unwrap } from '../../shared/api/client';
import { fetchAll } from '../../shared/api/page';

/** Справочники меняются редко: они загружаются один раз и обновляются через 5 минут. */
const STALE_TIME = 5 * 60_000;

/** Вместе с архивными: они могут остаться в уже созданных записях. */
export const directionsQuery = {
  queryKey: ['references', 'directions'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/references/directions', {
          params: { query: { status: 'all', ...page } },
          signal,
        }),
      ),
    ),
  staleTime: STALE_TIME,
} as const;

export const workUnitsQuery = {
  queryKey: ['references', 'work-units'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/references/work-units', {
          params: { query: { status: 'all', ...page } },
          signal,
        }),
      ),
    ),
  staleTime: STALE_TIME,
} as const;

export const enumLabelsQuery = {
  queryKey: ['references', 'enums'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    unwrap(api.GET('/api/v1/references/enums', { signal })),
  staleTime: Infinity,
} as const;
