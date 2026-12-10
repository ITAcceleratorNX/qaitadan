import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import type { DealResponse } from '../../shared/api/schema';
import { calculationsApi, calculationsKey } from './calculation/api';
import type { DealStage } from './stages';

/** Одна проверка для карточки и перехода с доски. */
export function useStagePrerequisite(
  deal: DealResponse | undefined,
  to?: DealStage | null,
) {
  const { can } = useAuth();
  const checkCalculation =
    (to === 'INDIVIDUAL_PROPOSAL' || to === 'FINAL_PROPOSAL') &&
    can('deal.finance.read');
  const id = deal?.id ?? '';
  const calculations = useQuery({
    queryKey: [...calculationsKey(id), 'list'],
    queryFn: ({ signal }) => calculationsApi.list(id, signal),
    enabled: !!deal && checkCalculation,
  });
  if (to === 'CONTRACT_APPROVAL' && !deal?.approvedProposalId)
    return 'Сначала зафиксируйте подтверждение финального КП.';
  if (!checkCalculation) return '';
  if (calculations.isError) return 'Не удалось проверить расчёт сделки.';
  if (calculations.isPending) return 'Проверяем расчёт сделки…';
  return calculations.data.some((c) => c.status === 'FIXED')
    ? ''
    : 'Перед переходом зафиксируйте расчёт проекта.';
}
