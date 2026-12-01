import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { Money } from '../../../platform/money/money';
import { Clock } from '../../../platform/time/clock';
import { assertSalesEditable, DEAL_STAGES } from '../domain/deal-policy';
import {
  assertAmountFits,
  assertApprovable,
  assertDraft,
  calculateProposal,
} from '../domain/proposal';
import { DealRepository } from './deal.repository';
import { ProposalRepository } from './proposal.repository';
import type { DealRecord, ProposalFields, ProposalRecord } from './sales.types';

@Injectable()
export class ProposalsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly deals: DealRepository,
    private readonly proposals: ProposalRepository,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}
  create(access: AccessContext, dealId: string, fields: ProposalFields) {
    return this.txHost.withTransaction(async () => {
      await this.deals.claim(access, dealId, P.DEAL_WRITE);
      const deal = await this.deals.get(access, dealId, P.DEAL_WRITE);
      this.assertEditable(deal);
      const snapshot = await this.prepare(fields, deal);
      const created = await this.proposals.create(
        dealId,
        access.userId,
        snapshot,
      );
      await this.record(null, created);
      return created;
    });
  }
  async update(
    access: AccessContext,
    id: string,
    version: number,
    fields: ProposalFields,
  ) {
    return this.change(access, id, version, async (before, deal) => {
      assertDraft(before.status);
      const snapshot = await this.prepare(fields, deal, before);
      return this.proposals.update(id, access.userId, snapshot);
    });
  }
  async send(access: AccessContext, id: string, version: number) {
    return this.change(access, id, version, (before) => {
      assertDraft(before.status);
      return this.proposals.setStatus(
        id,
        access.userId,
        'SENT',
        this.clock.now(),
      );
    });
  }
  async approve(access: AccessContext, id: string, version: number) {
    return this.change(access, id, version, async (before, deal) => {
      assertApprovable(before.status);
      const amount = Money.of(before.totalAmount)
        .multiply(before.fxRate ?? '1')
        .round();
      assertAmountFits(amount);
      if (deal.approvedProposalId) {
        const previous = await this.proposals.get(
          access,
          deal.approvedProposalId,
        );
        await this.proposals.supersede(previous.id);
        await this.record(previous, { ...previous, status: 'SUPERSEDED' });
      }
      const approved = await this.proposals.setStatus(
        id,
        access.userId,
        'APPROVED',
        this.clock.now(),
      );
      const afterDeal = await this.deals.save(deal.id, access.userId, {
        approvedProposalId: id,
        amount: amount.toString(),
      });
      await this.audit.recordChange({
        entityType: 'Deal',
        entityId: deal.id,
        before: deal,
        after: afterDeal,
      });
      return approved;
    });
  }
  async reject(access: AccessContext, id: string, version: number) {
    return this.change(access, id, version, (before) => {
      if (before.status !== 'SENT')
        throw new DomainError('PROPOSAL_STATE_INVALID');
      return this.proposals.setStatus(
        id,
        access.userId,
        'REJECTED',
        this.clock.now(),
      );
    });
  }
  private async change(
    access: AccessContext,
    id: string,
    version: number,
    apply: (
      before: ProposalRecord,
      deal: DealRecord,
    ) => Promise<ProposalRecord>,
  ) {
    const { dealId } = await this.proposals.get(access, id);
    return this.txHost.withTransaction(async () => {
      // Единый порядок: сделка → КП → позиции. Два согласования не блокируют друг друга навстречу.
      await this.deals.claim(access, dealId, P.DEAL_WRITE);
      await this.proposals.claim(id, version);
      const deal = await this.deals.get(access, dealId, P.DEAL_WRITE);
      this.assertEditable(deal);
      const before = await this.proposals.get(access, id);
      const after = await apply(before, deal);
      await this.record(before, after);
      return after;
    });
  }
  private async prepare(
    fields: ProposalFields,
    deal: DealRecord,
    before?: ProposalRecord,
  ) {
    await this.proposals.assertLinks(fields, deal, before);
    const fxRate =
      before &&
      fields.currency === before.currency &&
      (fields.fxRateDate ?? null) === before.fxRateDate
        ? before.fxRate
        : await this.proposals.exchangeRate(fields.currency, fields.fxRateDate);
    const totals = calculateProposal(
      fields.items,
      fields.currency,
      fields.discountAmount ?? '0',
    );
    assertAmountFits(
      Money.of(totals.totalAmount)
        .multiply(fxRate ?? '1')
        .round(),
    );
    return { ...fields, fxRate, ...totals };
  }
  private assertEditable(deal: DealRecord) {
    assertSalesEditable(deal);
    if (DEAL_STAGES.indexOf(deal.stage) < 3)
      throw new DomainError('DEAL_STAGE_INVALID');
  }
  private record(before: ProposalRecord | null, after: ProposalRecord) {
    return this.audit.recordChange({
      entityType: 'Proposal',
      entityId: after.id,
      before,
      after,
    });
  }
}
