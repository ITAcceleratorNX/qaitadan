import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { PROJECT_VOLUMES_KEY } from '../projects/scope/AssignmentVolumes';
import { WORKLOAD_KEY } from '../workload/api';
import { TASKS_KEY } from './api';

/**
 * После изменения задачи перечитываются задачи и всё, что от них зависит: объёмы проекта
 * (резерв и факт) и загрузка сотрудников.
 */
export function useRefreshTasks() {
  const client = useQueryClient();
  return useCallback(
    () =>
      Promise.all([
        client.invalidateQueries({ queryKey: TASKS_KEY }),
        client.invalidateQueries({ queryKey: PROJECT_VOLUMES_KEY }),
        client.invalidateQueries({ queryKey: WORKLOAD_KEY }),
      ]),
    [client],
  );
}
