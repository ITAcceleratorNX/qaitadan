import { useQueryClient } from '@tanstack/react-query';
import { PROJECTS_KEY } from '../projects/api';
import { EVENTS_KEY } from './api';

/** Событие стратсессии меняет и пункт проекта, поэтому перечитываются оба раздела. */
export function useRefreshEvents() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: EVENTS_KEY }),
      client.invalidateQueries({ queryKey: PROJECTS_KEY }),
    ]);
}
