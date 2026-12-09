import { useQueryClient } from '@tanstack/react-query';
import type { DealResponse } from '../../shared/api/schema';
import { DEALS_KEY } from './api';

export type DealModalProps = {
  deal: DealResponse;
  onClose: () => void;
};

/** После действия со сделкой воронка, списки и карточка загружаются заново. */
export function useRefreshDeals() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: DEALS_KEY });
}
