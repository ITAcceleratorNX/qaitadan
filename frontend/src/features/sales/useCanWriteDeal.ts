import type { DealResponse } from '../../shared/api/schema';
import { useRecordPermission } from '../auth/useRecordPermission';

/** Права на изменение именно этой сделки, с учётом направления и ответственного. */
export function useCanWriteDeal() {
  const can = useRecordPermission();
  return (deal: Pick<DealResponse, 'responsibleUserId' | 'directionId'>) =>
    can('deal.write', deal);
}
