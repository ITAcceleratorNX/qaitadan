import { clientProposalView } from './client-proposal-view';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { Money } from '../../../platform/money/money';
import { Clock } from '../../../platform/time/clock';
import { toBusinessDate } from '../../../platform/time/business-date';
import { assertSalesEditable, DEAL_STAGES } from '../domain/deal-policy';
import {
  assertAmountFits,
  assertApprovable,
  assertDraft,
  calculateProposal,
} from '../domain/proposal';
import { DealRepository } from './deal.repository';
import { CalculationStore } from './calculation.store';
import { calculatedProposal } from '../domain/calculated-proposal';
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
    private readonly calculations: CalculationStore,
  ) {}
  async preview(access: AccessContext, id: string) {
    const proposal = await this.proposals.get(access, id);
    const deal = await this.deals.get(access, proposal.dealId, P.DEAL_READ);
    const stored = await this.txHost.tx.proposalDocumentInfo.findUnique({
      where: { proposalId: id },
      select: { clientSnapshot: true },
    });
    if (proposal.lockedAt && stored?.clientSnapshot)
      return clientProposalView.parse(stored.clientSnapshot);
    const details = await this.txHost.tx.proposal.findUniqueOrThrow({
      where: { id },
      select: {
        createdBy: { select: { fullName: true } },
        deal: { select: { direction: { select: { name: true } } } },
        items: {
          select: { lineNo: true, workUnit: { select: { name: true } } },
        },
      },
    });
    const labels = await this.deals.labels([deal]);
    return clientProposalView.parse({
      title: proposal.documentInfo?.title ?? 'Коммерческое предложение',
      dealTitle: deal.title,
      clientName: labels.get(deal.id)?.clientName ?? '',
      authorName: details.createdBy?.fullName ?? null,
      directionName: details.deal.direction?.name ?? null,
      directionId: deal.directionId,
      number: proposal.number,
      currency: proposal.currency,
      totalAmount: proposal.totalAmount,
      projectPrice: !!proposal.sourceCalculationId,
      validUntil: proposal.validUntil,
      createdAt: proposal.createdAt.toISOString(),
      services: proposal.items.map(
        ({ name, billingType, workUnitId, volume, quantity, lineNo }) => ({
          name,
          unitName:
            details.items.find((item) => item.lineNo === lineNo)?.workUnit
              ?.name ?? null,
          billingType,
          workUnitId: workUnitId ?? null,
          volume: volume ?? null,
          quantity,
        }),
      ),
    });
  }
  createFromCalculation(
    access: AccessContext,
    dealId: string,
    fields: {
      calculationId: string;
      kind: 'INDIVIDUAL' | 'FINAL';
      requestKey?: string;
      validUntil?: string | null;
    },
  ) {
    return this.txHost.withTransaction(async () => {
      await this.deals.claim(access, dealId, P.DEAL_WRITE);
      const deal = await this.deals.get(access, dealId, P.DEAL_WRITE);
      this.assertEditable(deal);
      if (fields.requestKey) {
        const info = await this.txHost.tx.proposalDocumentInfo.findUnique({
          where: { requestKey: fields.requestKey },
          select: { proposalId: true },
        });
        if (info) {
          const previous = await this.proposals.get(access, info.proposalId);
          if (
            previous.dealId !== dealId ||
            previous.sourceCalculationId !== fields.calculationId ||
            previous.kind !== fields.kind ||
            previous.validUntil !== (fields.validUntil ?? null)
          )
            throw new DomainError('CONCURRENT_MODIFICATION');
          return previous;
        }
      }
      const calculation = await this.calculations.get(fields.calculationId);
      const calculationNo = await this.calculations.number(calculation);
      const snapshot = calculatedProposal(
        dealId,
        {
          id: calculation.id,
          dealId: calculation.dealId,
          status: calculation.status,
          price: calculation.snapshot?.totals.price ?? null,
          services: calculation.inputs.services,
        },
        fields.kind,
      );
      const created = await this.proposals.create(dealId, access.userId, {
        ...snapshot,
        validUntil: fields.validUntil,
      });
      await this.txHost.tx.proposalDocumentInfo.create({
        data: {
          proposalId: created.id,
          title:
            fields.kind === 'FINAL'
              ? 'Финальное коммерческое предложение'
              : 'Индивидуальное коммерческое предложение',
          reason: `На основании расчёта №${calculationNo}`,
          origin: 'CALCULATED',
          requestKey: fields.requestKey,
        },
      });
      const after = await this.proposals.get(access, created.id);
      await this.record(null, after);
      return after;
    });
  }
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
      if (before.sourceCalculationId)
        throw new DomainError('PROPOSAL_CALCULATION_IMMUTABLE');
      const snapshot = await this.prepare(fields, deal, before);
      return this.proposals.update(id, access.userId, snapshot);
    });
  }
  async send(access: AccessContext, id: string, version: number) {
    return this.change(access, id, version, async (before) => {
      assertDraft(before.status);
      if (
        before.kind === 'GENERAL' &&
        !(await this.txHost.tx.document.count({
          where: { type: 'PROPOSAL', content: { proposalId: before.id } },
        }))
      )
        throw new DomainError('DOCUMENT_FILES_REQUIRED');
      const snapshot = await this.preview(access, id);
      await this.txHost.tx.proposalDocumentInfo.upsert({
        where: { proposalId: id },
        create: {
          proposalId: id,
          title: snapshot.title,
          reason: 'Отправлено клиенту',
          origin: before.sourceCalculationId ? 'CALCULATED' : 'EXTERNAL',
        },
        update: {},
      });
      await this.txHost.tx
        .$executeRaw`UPDATE proposal_document_info SET client_snapshot = ${JSON.stringify(snapshot)}::jsonb WHERE proposal_id = ${id}::uuid`;
      return this.proposals.setStatus(
        id,
        access.userId,
        'SENT',
        this.clock.now(),
      );
    });
  }
  async approve(
    access: AccessContext,
    id: string,
    version: number,
    confirmation?: { confirmedOn: string; comment: string },
  ) {
    return this.change(access, id, version, async (before, deal) => {
      assertApprovable(before.status);
      if (before.kind === 'GENERAL')
        throw new DomainError('PROPOSAL_STATE_INVALID');
      if (confirmation) {
        if (
          deal.stage !== 'FINAL_PROPOSAL' ||
          !deal.directionId ||
          before.kind !== 'FINAL' ||
          before.status !== 'SENT' ||
          !before.sourceCalculationId
        )
          throw new DomainError('PROPOSAL_CONFIRMATION_REQUIRED');
        if (
          confirmation.confirmedOn > toBusinessDate(this.clock.now()) ||
          !confirmation.comment.trim()
        )
          throw new DomainError('PROPOSAL_CONFIRMATION_INVALID');
        await this.proposals.confirm(id, access.userId, confirmation);
      } else if (before.sourceCalculationId && before.kind === 'FINAL') {
        throw new DomainError('PROPOSAL_CONFIRMATION_REQUIRED');
      }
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
      const before = await this.proposals.get(access, id);
      this.assertEditable(deal, before.kind);
      if (before.sourceCalculationId) {
        const source = await this.calculations.get(before.sourceCalculationId);
        if (source.status !== 'APPROVED')
          throw new DomainError('PROPOSAL_CALCULATION_REPLACED');
      }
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
  private assertEditable(deal: DealRecord, kind?: string) {
    if (kind === 'GENERAL') {
      if (
        deal.status !== 'OPEN' ||
        !['QUALIFICATION', 'FIRST_CALL'].includes(deal.stage)
      )
        throw new DomainError('DEAL_STAGE_INVALID');
      return;
    }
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
