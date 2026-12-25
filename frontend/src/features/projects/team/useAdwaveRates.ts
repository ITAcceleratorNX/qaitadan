import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { formatDate, today } from '../../../shared/lib/format';
import { useToast } from '../../../shared/ui/Toast';
import {
  adwaveRates,
  rateReason,
  ratesKey,
  type Rate,
} from '../../finance/adwave/rates';

/** Ставка на сегодня или ближайший период назначения. */
function currentRate(rates: Rate[]) {
  const day = today();
  return (
    rates.find((r) => r.periodStartsOn <= day && r.periodEndsOn >= day) ??
    rates.find((r) => r.status === 'NEEDS_CLARIFICATION') ??
    rates.at(-1)
  );
}

/** Ставки участников AdWave и повторная проверка условий (ТЗ 2.1 §5–6). */
export function useAdwaveRates(projectId: string, enabled: boolean) {
  const cache = useQueryClient();
  const toast = useToast();
  const rates = useQuery({
    queryKey: ratesKey(projectId),
    queryFn: ({ signal }) => adwaveRates.forProject(projectId, signal),
    enabled,
    ...SENSITIVE,
  });
  const recheck = useMutation({
    mutationFn: (id: string) => adwaveRates.check(id),
    // Результат виден сразу: ставка закреплена или почему всё ещё нет
    onSuccess: (views) => {
      const open = views.find((v) => v.status === 'NEEDS_CLARIFICATION');
      if (!open) toast.success('Условия закреплены');
      else
        toast.error(
          `Всё ещё требует уточнения: ${open.reason ? rateReason[open.reason].toLowerCase() : 'условия не найдены'} (${formatDate(open.date)}). ` +
            'Условия сотрудника должны действовать с даты начала участия.',
        );
    },
    onSettled: () => cache.invalidateQueries({ queryKey: ratesKey(projectId) }),
  });
  return {
    rateOf: (id: string) =>
      currentRate((rates.data ?? []).filter((r) => r.assignmentId === id)),
    recheck: (id: string) => {
      recheck.mutate(id);
    },
    error: rates.error ?? recheck.error,
  };
}
