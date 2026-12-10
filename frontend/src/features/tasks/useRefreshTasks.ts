import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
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
        client.invalidateQueries({ queryKey: ['project-volumes'] }),
        client.invalidateQueries({ queryKey: ['workload'] }),
      ]),
    [client],
  );
}
