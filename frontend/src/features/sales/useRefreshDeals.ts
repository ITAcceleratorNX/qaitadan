import { useQueryClient } from '@tanstack/react-query';
import type { DealResponse } from '../../shared/api/schema';
import { DOCUMENTS_KEY } from '../documents/api';
import { DEALS_KEY } from './api';

export type DealModalProps = {
  deal: DealResponse;
  onClose: () => void;
};

/** После действия со сделкой воронка, списки и карточка загружаются заново. */
export function useRefreshDeals() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: DEALS_KEY }),
      queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY }),
    ]);
  };
}
