import { useQueryClient } from '@tanstack/react-query';
import { DEALS_KEY } from '../sales/api';
import { DOCUMENTS_KEY } from './api';
export function useRefreshDocuments() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: DOCUMENTS_KEY }),
      client.invalidateQueries({ queryKey: DEALS_KEY }),
    ]);
  };
}
