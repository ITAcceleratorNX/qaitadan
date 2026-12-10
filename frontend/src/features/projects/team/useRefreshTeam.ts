import { useQueryClient } from '@tanstack/react-query';
import { PROJECTS_KEY } from '../api';

/** Состав меняет и карточку (версия, сводка команды), поэтому перечитывается весь раздел. */
export function useRefreshTeam() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: PROJECTS_KEY });
}
