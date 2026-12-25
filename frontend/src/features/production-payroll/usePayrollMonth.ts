import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { ApiError } from '../../shared/api/errors';
import { SENSITIVE } from '../../shared/api/sensitive';
import {
  monthKey,
  productionPayrollApi,
  productionPayrollKey,
  type Run,
} from './api';

/** Источник изменили или суммы внесли: состояние месяца и версия перечитываются. */
export function useRefreshPayroll() {
  const cache = useQueryClient();
  return () => cache.invalidateQueries({ queryKey: productionPayrollKey });
}

/** Состояние месяца. Правку мог сохранить другой человек, поэтому в покое — редкая проверка. */
export const usePayrollMonth = (directionId: string, month: string) =>
  useQuery({
    ...SENSITIVE,
    queryKey: monthKey(directionId, month),
    queryFn: ({ signal }) =>
      productionPayrollApi.month(directionId, month, signal),
    refetchInterval: ({ state }) =>
      state.data?.state === 'UPDATING' ? 2_000 : 30_000,
  });

/**
 * Запуск расчёта. Ключ повтора живёт, пока ответа не было: запрос мог выполниться, и второй
 * его не повторит. После ответа новое нажатие — новый расчёт.
 */
export function useCalculate(
  directionId: string,
  month: string,
  run: Run | null,
) {
  const refresh = useRefreshPayroll();
  const key = useRef<string>(undefined);
  return useMutation({
    mutationFn: () => {
      key.current ??= crypto.randomUUID();
      return productionPayrollApi.calculate({
        directionId,
        month,
        expectedVersion: run?.versionNo ?? null,
        idempotencyKey: key.current,
      });
    },
    onSettled: (_, error) => {
      if (!error || (error instanceof ApiError && error.status < 500))
        key.current = undefined;
      return refresh();
    },
  });
}
