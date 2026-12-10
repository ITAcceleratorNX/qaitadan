import { useQueryClient } from '@tanstack/react-query';
import { PROJECTS_KEY } from './api';

/** После действия (и после 409) реестр и карточка перечитываются с сервера. */
export function useRefreshProjects() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: PROJECTS_KEY });
}
