import { Injectable } from '@nestjs/common';
import { type AccessContext, type Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { SalesFacade } from '../../sales';
import { assertCommercialMatch } from '../domain/commercial-terms';
import type { ContractHead, ContractSnapshot } from './contracts.types';

@Injectable()
export class ContractCommercialTerms {
  constructor(private readonly sales: SalesFacade) {}

  async source(
    access: AccessContext,
    head: ContractHead,
    sourceId: string | null,
    permission: Permission,
  ) {
    if (!sourceId) return null;
    const deal = await this.sales.readDeal(access, head.dealId, permission);
    const proposal = await this.sales.approvedProposal(
      access,
      deal,
      sourceId,
      permission,
    );
    if (!proposal.sourceCalculationId) return null;
    if (deal.approvedProposalId !== sourceId || !proposal.confirmation)
      throw new DomainError('CONTRACT_COMMERCIAL_MISMATCH');
    return { ...proposal, amount: proposal.totalAmount };
  }

  async assert(
    access: AccessContext,
    head: ContractHead,
    snapshot: ContractSnapshot,
    permission: Permission,
  ) {
    const source = await this.source(
      access,
      head,
      snapshot.sourceProposalId,
      permission,
    );
    if (source) assertCommercialMatch(source, snapshot);
  }
}
