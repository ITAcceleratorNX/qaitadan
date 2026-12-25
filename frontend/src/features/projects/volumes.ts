import { api, unwrap } from '../../shared/api/client';
import type { ProjectVolumeResponse } from '../../shared/api/schema';
import { PROJECTS_KEY } from './api';

export type VolumeRow = ProjectVolumeResponse;

/**
 * Ключ объёмов по исполнителям — внутри ключей проектов: его сбрасывают и распределение,
 * и задачник после постановки, отмены и приёмки.
 */
export const PROJECT_VOLUMES_KEY = [...PROJECTS_KEY, 'volumes'] as const;

/** Персональные планы периода; без периода — последний. */
export const projectVolumesQuery = (projectId: string, periodId?: string) => ({
  queryKey: [...PROJECT_VOLUMES_KEY, projectId, periodId ?? 'latest'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    unwrap(
      api.GET('/api/v1/projects/{id}/volumes', {
        params: {
          path: { id: projectId },
          query: periodId ? { periodId } : {},
        },
        signal,
      }),
    ),
});
