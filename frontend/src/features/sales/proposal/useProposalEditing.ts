import { DOCUMENTS_KEY, documentsApi } from '../../documents/api';
import { useQuery } from '@tanstack/react-query';
import type {
  DealResponse,
  ProposalResponse,
} from '../../../shared/api/schema';
import { useAuth } from '../../auth/AuthContext';
import { calculationsApi, calculationsKey } from '../calculation/api';

export function useDealCalculations(dealId: string) {
  const { can } = useAuth();
  return useQuery({
    queryKey: [...calculationsKey(dealId), 'list'],
    queryFn: ({ signal }) => calculationsApi.list(dealId, signal),
    enabled: can('deal.finance.read'),
  });
}

/** Действия доступны только на подходящем этапе и для действующего расчёта. */
export function useProposalEditing(deal: DealResponse, canWrite: boolean) {
  const calculations = useDealCalculations(deal.id);
  const open = canWrite && deal.status === 'OPEN';
  const generalEditable =
    open && ['QUALIFICATION', 'FIRST_CALL'].includes(deal.stage ?? '');
  const editable =
    open &&
    [
      'PROJECT_CALCULATION',
      'INDIVIDUAL_PROPOSAL',
      'SECOND_CALL',
      'FINAL_PROPOSAL',
    ].includes(deal.stage ?? '');
  const sourceReplaced = (proposal: ProposalResponse) =>
    calculations.data?.some(
      (c) => c.id === proposal.sourceCalculationId && c.status === 'SUPERSEDED',
    ) ?? false;
  const canChange = (proposal: ProposalResponse) =>
    (proposal.kind === 'GENERAL' ? generalEditable : editable) &&
    (!proposal.sourceCalculationId ||
      (calculations.data?.some(
        (c) => c.id === proposal.sourceCalculationId && c.status === 'FIXED',
      ) ??
        false));
  return {
    generalEditable,
    editable,
    sourceReplaced,
    canChange,
    error: calculations.error,
  };
}

export function useProposalFiles(
  dealId: string,
  proposals?: ProposalResponse[],
) {
  const files = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'files', dealId],
    queryFn: ({ signal }) => documentsApi.files(dealId, signal),
    enabled: !!proposals?.some(
      (p) => p.kind === 'GENERAL' && p.status === 'DRAFT',
    ),
  });
  const needsFile = (p: ProposalResponse) =>
    p.kind === 'GENERAL' &&
    (!files.isSuccess ||
      !files.data.some((f) => f.proposalId === p.id && f.type === 'PROPOSAL'));
  return { files, needsFile };
}
