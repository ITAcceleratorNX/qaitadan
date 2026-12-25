import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SENSITIVE } from '../../shared/api/sensitive';
import { useAttemptKey } from '../../shared/lib/requestKey';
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

/** Запуск расчёта: потерянный ответ повторяет тот же запрос, новое нажатие — новый расчёт. */
export function useCalculate(
  directionId: string,
  month: string,
  run: Run | null,
) {
  const refresh = useRefreshPayroll();
  const { keyOf, settle } = useAttemptKey();
  return useMutation({
    mutationFn: () => {
      const body = {
        directionId,
        month,
        expectedVersion: run?.versionNo ?? null,
      };
      return productionPayrollApi.calculate({
        ...body,
        idempotencyKey: keyOf(body),
      });
    },
    onSettled: (_, error) => {
      settle(error);
      return refresh();
    },
  });
}
