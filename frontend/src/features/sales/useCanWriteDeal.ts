import type { DealResponse } from '../../shared/api/schema';
import { useAuth } from '../auth/AuthContext';

/**
 * Может ли пользователь вести эту сделку: РОП — только свою (область RESPONSIBLE).
 * Чтение всех продаж не даёт права менять этапы. Окончательно решает backend.
 */
export function useCanWriteDeal() {
  const { user, scopesOf } = useAuth();
  const scopes = scopesOf('deal.write');
  return (deal: Pick<DealResponse, 'responsibleUserId'>) =>
    scopes.includes('ALL') ||
    (scopes.includes('RESPONSIBLE') && deal.responsibleUserId === user?.id);
}
