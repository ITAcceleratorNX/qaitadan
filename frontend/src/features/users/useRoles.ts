import { useQuery } from '@tanstack/react-query';
import type { RoleSummaryResponse } from '../../shared/api/schema';
import { useAuth } from '../auth/AuthContext';
import { rolesQuery } from '../roles/api';

const NONE: RoleSummaryResponse[] = [];

/** Роли из GET /roles; пусто, пока список не загрузился или нет права roles.read. */
export function useRoles(): RoleSummaryResponse[] {
  const { can } = useAuth();
  const { data } = useQuery({ ...rolesQuery, enabled: can('roles.read') });
  return data ?? NONE;
}
