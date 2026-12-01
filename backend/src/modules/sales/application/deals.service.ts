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
  returnDeal,
  type DealStage,
} from '../domain/deal-policy';
import { DealRepository, type DealChange } from './deal.repository';
import type { DealFields, DealRecord } from './sales.types';

@Injectable()
export class DealsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly deals: DealRepository,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}
  create(access: AccessContext, fields: DealFields) {
    return this.txHost.withTransaction(async () => {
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
        stage: advanceDeal(
          before,
          to,
          await this.deals.hasApprovedFinal(before),
        ),
      }),
      comment,
    );
  }
  lose(
    access: AccessContext,
    id: string,
    version: number,
    reasonId: string,
    comment: string,
  ) {
    return this.change(
      access,
      id,
      version,
      async (before) => {
        assertCanLose(before, reasonId, comment);
        await this.deals.assertLossReason(reasonId);
        return {
          status: 'LOST',
          lostReasonId: reasonId,
          lostComment: comment,
          lostAt: this.clock.now(),
        };
      },
      comment,
    );
  }
  returnToProposal(
    access: AccessContext,
    id: string,
    version: number,
    comment: string,
  ) {
    return this.change(
      access,
      id,
      version,
      (before) => Promise.resolve({ stage: returnDeal(before, comment) }),
      comment,
    );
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
