import { type AccessContext, P } from '../../../access/policy';
import type { DealRecord, ProposalRecord } from '../application/sales.types';
import { Money } from '../../../platform/money/money';

export function presentDeal(access: AccessContext, deal: DealRecord) {
  const summary = {
    id: deal.id,
    number: deal.number,
    amount: deal.amount,
    currency: 'KZT' as const,
  };
  const matches = { RESPONSIBLE: access.userId === deal.responsibleUserId };
  if (!access.allows(P.DEAL_READ, deal.directionId, matches)) return summary;
  return { ...deal, ...summary };
}
export function presentProposal(proposal: ProposalRecord) {
  return {
    ...proposal,
    amountKzt: Money.of(proposal.totalAmount)
      .multiply(proposal.fxRate ?? '1')
      .toString(),
  };
}
