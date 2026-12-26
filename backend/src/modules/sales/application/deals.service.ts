import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import {
  advanceDeal,
  assertCanLose,
  assertDirection,
  assertSalesEditable,
  type DealStage,
} from '../domain/deal-policy';
import { DealRepository, type DealChange } from './deal.repository';
import { SalesMetrics } from './sales-metrics';
import { ClientsService } from './clients.service';
import { CalculationStore } from './calculation.store';
import type { ClientFields, DealFields, DealRecord } from './sales.types';

@Injectable()
export class DealsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly deals: DealRepository,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
    private readonly metrics: SalesMetrics,
    private readonly clients: ClientsService,
    private readonly calculations: CalculationStore,
  ) {}
  async create(access: AccessContext, fields: DealFields) {
    const deal = await this.txHost.withTransaction(async () => {
      await this.deals.assertResponsible(
        access.userId,
        fields.directionId ?? null,
      );
      await this.deals.assertLinks(access, fields);
      const created = await this.deals.create(access.userId, fields);
      await this.deals.recordStage(
        null,
        created,
        access.userId,
        this.clock.now(),
      );
      await this.record(null, created);
      return created;
    });
    this.metrics.dealCreated();
    return deal;
  }
  /** ТЗ: клиент и первая сделка создаются вместе или не создаются вовсе. */
  createWithClient(
    access: AccessContext,
    client: ClientFields,
    deal: Omit<DealFields, 'clientId' | 'contactId'>,
  ) {
    if (!access.can(P.CLIENT_WRITE)) throw new DomainError('FORBIDDEN');
    return this.txHost.withTransaction(async () => {
      const created = await this.clients.create(access, client);
      return this.create(access, { ...deal, clientId: created.id });
    });
  }
  update(
    access: AccessContext,
    id: string,
    { version, ...fields }: Partial<DealFields> & { version: number },
  ) {
    return this.change(access, id, version, async (before) => {
      assertSalesEditable(before);
      if (fields.amount !== undefined && before.approvedProposalId)
        throw new DomainError('DEAL_AMOUNT_FROM_PROPOSAL');
      const after = { ...before, ...fields };
      assertDirection(after);
      await this.deals.assertResponsible(
        before.responsibleUserId,
        after.directionId,
      );
      await this.deals.assertLinks(access, after, before);
      return fields;
    });
  }
  stage(
    access: AccessContext,
    id: string,
    version: number,
    to: DealStage,
    comment?: string,
  ) {
    return this.change(
      access,
      id,
      version,
      async (before) => ({
        stage: advanceDeal(before, to, {
          hasFinalProposal: await this.deals.hasApprovedFinal(before),
          hasFixedCalculation: await this.calculations.hasFixed(before.id),
          hasSentProposal: await this.deals.hasSentIndividual(before.id),
        }),
      }),
      comment,
    );
  }
  async lose(
    access: AccessContext,
    id: string,
    version: number,
    reasonId: string,
    comment: string,
  ) {
    let reason = '';
    const deal = await this.change(
      access,
      id,
      version,
      async (before) => {
        assertCanLose(before, reasonId, comment);
        reason = await this.deals.lossReasonCode(reasonId);
        return {
          status: 'LOST',
          lostReasonId: reasonId,
          lostComment: comment,
          lostAt: this.clock.now(),
        };
      },
      comment,
    );
    this.metrics.dealLost(reason);
    return deal;
  }
  reassign(
    access: AccessContext,
    id: string,
    version: number,
    responsibleUserId: string,
  ) {
    return this.txHost.withTransaction(async () => {
      await this.deals.claim(access, id, P.DEAL_REASSIGN, version);
      const before = await this.deals.get(access, id, P.DEAL_REASSIGN);
      await this.deals.assertResponsible(responsibleUserId, before.directionId);
      const after = await this.deals.save(id, access.userId, {
        responsibleUserId,
      });
      await this.record(before, after);
      return after;
    });
  }
  private change(
    access: AccessContext,
    id: string,
    version: number,
    decide: (before: DealRecord) => Promise<DealChange>,
    comment?: string,
  ) {
    return this.txHost.withTransaction(async () => {
      await this.deals.claim(access, id, P.DEAL_WRITE, version);
      const before = await this.deals.get(access, id, P.DEAL_WRITE);
      const fields = await decide(before);
      const after = await this.deals.save(id, access.userId, fields);
      if (before.stage !== after.stage || before.status !== after.status) {
        await this.deals.recordStage(
          before,
          after,
          access.userId,
          this.clock.now(),
          comment,
        );
      }
      await this.record(before, after);
      return after;
    });
  }
  private record(before: DealRecord | null, after: DealRecord) {
    return this.audit.recordChange({
      entityType: 'Deal',
      entityId: after.id,
      before,
      after,
    });
  }
}
