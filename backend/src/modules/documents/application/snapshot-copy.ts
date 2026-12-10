import { Money } from '../../../platform/money/money';
import type { SalesProposal } from '../../sales';
import { assertContractAmount } from '../domain/contract-snapshot';
import type { ContractSnapshot, NewVersionSnapshot } from './contracts.types';

export function proposalSnapshot(proposal: SalesProposal): NewVersionSnapshot {
  const snapshot = {
    currency: proposal.currency,
    fxRate: proposal.fxRate,
    fxRateDate: proposal.fxRateDate,
    amount: proposal.totalAmount,
    discountAmount: proposal.discountAmount,
    sourceProposalId: proposal.id,
    items: proposal.items,
  };
  assertContractAmount(
    Money.of(snapshot.amount)
      .multiply(snapshot.fxRate ?? '1')
      .round(),
  );
  return snapshot;
}
export function copySnapshot(snapshot: ContractSnapshot): NewVersionSnapshot {
  assertContractAmount(
    Money.of(snapshot.amount)
      .multiply(snapshot.fxRate ?? '1')
      .round(),
  );
  return {
    templateVersionId: snapshot.templateVersionId,
    currency: snapshot.currency,
    fxRate: snapshot.fxRate,
    fxRateDate: snapshot.fxRateDate,
    amount: snapshot.amount,
    discountAmount: snapshot.discountAmount,
    sourceProposalId: snapshot.sourceProposalId,
    startsOn: snapshot.startsOn,
    endsOn: snapshot.endsOn,
    periodLength: snapshot.periodLength,
    periodUnit: snapshot.periodUnit,
    externalUrl: snapshot.externalUrl,
    items: snapshot.items,
  };
}
