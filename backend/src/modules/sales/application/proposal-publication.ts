import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DealRepository } from './deal.repository';
import { ProposalRepository } from './proposal.repository';

@Injectable()
export class ProposalPublication {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly deals: DealRepository,
    private readonly proposals: ProposalRepository,
    private readonly audit: AuditWriter,
  ) {}
  general(
    access: AccessContext,
    dealId: string,
    fields: { title: string; reason: string; requestKey?: string },
  ) {
    return this.txHost.withTransaction(async () => {
      await this.deals.claim(access, dealId, P.DEAL_WRITE);
      const deal = await this.deals.get(access, dealId, P.DEAL_WRITE);
      if (
        deal.status !== 'OPEN' ||
        !['QUALIFICATION', 'FIRST_CALL'].includes(deal.stage)
      )
        throw new DomainError('DEAL_STAGE_INVALID');
      if (fields.requestKey) {
        const existing = await this.txHost.tx.proposalDocumentInfo.findUnique({
          where: { requestKey: fields.requestKey },
          include: { proposal: { select: { dealId: true } } },
        });
        if (existing) {
          if (
            existing.proposal.dealId !== dealId ||
            existing.title !== fields.title ||
            existing.reason !== fields.reason
          )
            throw new DomainError('CONCURRENT_MODIFICATION');
          return this.proposals.get(access, existing.proposalId);
        }
      }
      const proposal = await this.proposals.create(dealId, access.userId, {
        kind: 'GENERAL',
        currency: 'KZT',
        fxRate: null,
        totalAmount: '0.00',
        discountAmount: '0.00',
        items: [],
      });
      await this.txHost.tx.proposalDocumentInfo.create({
        data: {
          proposalId: proposal.id,
          title: fields.title,
          reason: fields.reason,
          origin: 'EXTERNAL',
          requestKey: fields.requestKey,
        },
      });
      await this.audit.recordChange({
        entityType: 'Proposal',
        entityId: proposal.id,
        before: null,
        after: {
          dealId,
          kind: proposal.kind,
          title: fields.title,
          reason: fields.reason,
        },
      });
      return this.proposals.get(access, proposal.id);
    });
  }
  async rename(
    access: AccessContext,
    id: string,
    version: number,
    title: string,
  ) {
    const ref = await this.proposals.get(access, id);
    return this.txHost.withTransaction(async () => {
      await this.deals.claim(access, ref.dealId, P.DEAL_WRITE);
      await this.proposals.claim(id, version);
      const before = await this.proposals.get(access, id);
      if (before.kind !== 'GENERAL' || before.status !== 'DRAFT')
        throw new DomainError('PROPOSAL_LOCKED');
      const deal = await this.deals.get(access, ref.dealId, P.DEAL_WRITE);
      if (
        deal.status !== 'OPEN' ||
        !['QUALIFICATION', 'FIRST_CALL'].includes(deal.stage)
      )
        throw new DomainError('DEAL_STAGE_INVALID');
      await this.txHost.tx.proposalDocumentInfo.update({
        where: { proposalId: id },
        data: { title },
      });
      const after = await this.proposals.get(access, id);
      await this.audit.recordChange({
        entityType: 'Proposal',
        entityId: id,
        before,
        after,
      });
      return after;
    });
  }
  async revise(
    access: AccessContext,
    id: string,
    version: number,
    reason: string,
  ) {
    const ref = await this.proposals.get(access, id);
    return this.txHost.withTransaction(async () => {
      await this.deals.claim(access, ref.dealId, P.DEAL_WRITE);
      await this.proposals.claim(id, version);
      const before = await this.proposals.get(access, id);
      const deal = await this.deals.get(access, before.dealId, P.DEAL_WRITE);
      if (
        deal.status !== 'OPEN' ||
        ['CONTRACT_APPROVAL', 'CONTRACT_SIGNED'].includes(deal.stage)
      )
        throw new DomainError('DEAL_STAGE_INVALID');
      if (
        before.sourceCalculationId &&
        !(await this.txHost.tx.proposal.count({
          where: { id: before.sourceCalculationId, status: 'APPROVED' },
        }))
      )
        throw new DomainError('PROPOSAL_CALCULATION_REPLACED');
      const created = await this.proposals.create(deal.id, access.userId, {
        kind: before.kind,
        currency: before.currency,
        fxRate: before.fxRate,
        fxRateDate: before.fxRateDate,
        totalAmount: before.totalAmount,
        discountAmount: before.discountAmount,
        validUntil: before.validUntil,
        sourceCalculationId: before.sourceCalculationId,
        items: before.items,
      });
      const attachments = await this.txHost.tx.document.findMany({
        where: { type: 'PROPOSAL', content: { proposalId: id } },
        include: { content: { select: { sha256: true } } },
      });
      for (const file of attachments) {
        if (!file.content) continue;
        const copied = await this.txHost.tx.document.create({
          data: {
            type: file.type,
            fileName: file.fileName,
            mimeType: file.mimeType,
            sizeBytes: file.sizeBytes,
            dealId: deal.id,
          },
        });
        await this.txHost.tx
          .$executeRaw`INSERT INTO document_contents (document_id, bytes, sha256, proposal_id) SELECT ${copied.id}::uuid, bytes, sha256, ${created.id}::uuid FROM document_contents WHERE document_id = ${file.id}::uuid`;
        await this.audit.recordChange({
          entityType: 'Document',
          entityId: copied.id,
          before: null,
          after: {
            sourceDocumentId: file.id,
            proposalId: created.id,
            dealId: deal.id,
          },
        });
      }
      const info = await this.txHost.tx.proposalDocumentInfo.findUnique({
        where: { proposalId: before.id },
      });
      await this.txHost.tx.proposalDocumentInfo.create({
        data: {
          proposalId: created.id,
          title: info?.title ?? 'Коммерческое предложение',
          reason,
          origin: info?.origin ?? 'CALCULATED',
        },
      });
      await this.audit.recordChange({
        entityType: 'Proposal',
        entityId: created.id,
        before: null,
        after: { dealId: deal.id, sourceProposalId: id, reason },
      });
      return this.proposals.get(access, created.id);
    });
  }
}
