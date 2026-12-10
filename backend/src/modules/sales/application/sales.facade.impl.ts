import type { PageRequest } from '../../../platform/http/page';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, type Permission, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { returnDeal, signDeal } from '../domain/deal-policy';
import { DealRepository } from './deal.repository';
import { ProposalRepository } from './proposal.repository';
import { SalesFacade } from './sales.facade';
import type { DealRecord } from './sales.types';

@Injectable()
export class SalesFacadeImpl extends SalesFacade {
  claimWorkDeal(
    access: AccessContext,
    id: string,
    anchor: import('../../../access/policy').WorkAnchor,
  ) {
    return this.deals.claimWork(access, id, anchor);
  }
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly deals: DealRepository,
    private readonly proposals: ProposalRepository,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {
    super();
  }
  async claimProjectDeal(
    access: AccessContext,
    id: string,
    projectId: string,
    permission: Permission,
  ) {
    this.assertTransaction();
    await this.deals.claimProject(access, id, projectId, permission);
    // Родитель уже проверен через область проекта; чтение не должно подменять её областью сделки.
    return this.deals.forProject(access, id, projectId, permission);
  }
  awaitingTeam(
    access: AccessContext,
    permission: Permission,
    page: PageRequest,
  ) {
    return this.deals.atStage(
      access,
      permission,
      { stage: 'CONTRACT_APPROVAL', status: 'OPEN' },
      page,
    );
  }
  readDeal(access: AccessContext, id: string, permission: Permission) {
    return this.deals.get(access, id, permission);
  }
  async claimDeal(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ) {
    this.assertTransaction();
    await this.deals.claim(access, id, permission, version);
    return this.deals.get(access, id, permission);
  }
  async approvedProposal(
    access: AccessContext,
    deal: DealRecord,
    proposalId = deal.approvedProposalId ?? '',
    permission: Permission = P.DEAL_READ,
  ) {
    await this.deals.get(access, deal.id, permission);
    if (!proposalId) throw new DomainError('FINAL_PROPOSAL_REQUIRED');
    const proposal = await this.proposals.get(access, proposalId, permission);
    if (
      proposal.dealId !== deal.id ||
      proposal.status !== 'APPROVED' ||
      proposal.kind !== 'FINAL'
    )
      throw new DomainError('FINAL_PROPOSAL_REQUIRED');
    return proposal;
  }
  async markSigned(access: AccessContext, deal: DealRecord, amountKzt: string) {
    this.assertTransaction();
    const after = await this.deals.save(deal.id, access.userId, {
      stage: signDeal(deal),
      status: 'WON',
      wonAt: this.clock.now(),
      amount: amountKzt,
    });
    await this.recordTransition(access, deal, after);
  }
  async returnToProposal(
    access: AccessContext,
    deal: DealRecord,
    comment: string,
  ) {
    this.assertTransaction();
    const after = await this.deals.save(deal.id, access.userId, {
      stage: returnDeal(deal, comment),
    });
    await this.recordTransition(access, deal, after, comment);
    return after;
  }
  private async recordTransition(
    access: AccessContext,
    before: DealRecord,
    after: DealRecord,
    comment?: string,
  ) {
    await this.deals.recordStage(
      before,
      after,
      access.userId,
      this.clock.now(),
      comment,
    );
    await this.audit.recordChange({
      entityType: 'Deal',
      entityId: after.id,
      before,
      after,
    });
  }
  private assertTransaction() {
    if (!this.txHost.isTransactionActive())
      throw new Error('Sales mutation requires an active transaction');
  }
}
