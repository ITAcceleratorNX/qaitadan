import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';
import {
  type AccessContext,
  P,
  type Permission,
  projectsInScope,
  rolesGrantingWhere,
  workDealsInScope,
  type WorkAnchor,
} from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import type { DealStage, DealStatus } from '../domain/deal-policy';
import { assertSelectable, claimVersion } from '../../../platform/records';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  DealRepository,
  type DealChange,
} from '../application/deal.repository';
import type {
  DealFields,
  DealFilter,
  DealRecord,
} from '../application/sales.types';
import { assertClientLink, dealsInScope } from './sales-scope';
import { dealListWhere } from './deal-search';
import { dealLabels } from './deal-labels';

@Injectable()
export class PrismaDealRepository extends DealRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async claimWork(access: AccessContext, id: string, anchor: WorkAnchor) {
    const db = this.txHost.tx;
    const scope = workDealsInScope(access, anchor);
    await claimVersion(
      {
        updateMany: ({ where, data }) =>
          db.deal.updateMany({ where: { AND: [where, scope] }, data }),
        count: ({ where }) => db.deal.count({ where: { AND: [where, scope] } }),
      },
      id,
    );
  }
  async claimProject(
    access: AccessContext,
    id: string,
    projectId: string,
    permission: Permission,
  ) {
    const db = this.txHost.tx;
    const scope = {
      projects: {
        some: { AND: [{ id: projectId }, projectsInScope(access, permission)] },
      },
    };
    await claimVersion(
      {
        updateMany: ({ where, data }) =>
          db.deal.updateMany({ where: { AND: [where, scope] }, data }),
        count: ({ where }) => db.deal.count({ where: { AND: [where, scope] } }),
      },
      id,
    );
  }
  async forProject(
    access: AccessContext,
    id: string,
    projectId: string,
    permission: Permission,
  ) {
    const row = await this.txHost.tx.deal.findFirst({
      where: {
        id,
        projects: {
          some: {
            AND: [{ id: projectId }, projectsInScope(access, permission)],
          },
        },
      },
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toDeal(row);
  }
  async list(access: AccessContext, filter: DealFilter) {
    const where = dealListWhere(access, filter);
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.deal.findMany({
        where,
        orderBy: [{ number: 'desc' }],
        ...pageWindow(filter),
      }),
      db.deal.count({ where }),
    ]);
    return toPage(rows.map(toDeal), total, filter);
  }
  async atStage(
    access: AccessContext,
    permission: Permission,
    stage: { stage: DealStage; status: DealStatus },
    page: PageRequest,
  ) {
    const where = {
      AND: [stage, dealsInScope(access, permission)],
    };
    const [rows, total] = await Promise.all([
      this.txHost.tx.deal.findMany({
        where,
        orderBy: [{ number: 'asc' }],
        ...pageWindow(page),
      }),
      this.txHost.tx.deal.count({ where }),
    ]);
    return toPage(rows.map(toDeal), total, page);
  }
  async get(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.deal.findFirst({
      where: { AND: [{ id }, dealsInScope(access, permission)] },
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toDeal(row);
  }
  async claim(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ) {
    const db = this.txHost.tx;
    const scope = dealsInScope(access, permission);
    await claimVersion(
      {
        updateMany: ({ where, data }) =>
          db.deal.updateMany({ where: { AND: [where, scope] }, data }),
        count: ({ where }) => db.deal.count({ where: { AND: [where, scope] } }),
      },
      id,
      version,
    );
  }
  async create(actorId: string, fields: DealFields) {
    return toDeal(
      await this.txHost.tx.deal.create({
        data: {
          ...dealData(fields),
          responsibleUserId: actorId,
          createdById: actorId,
          updatedById: actorId,
        },
      }),
    );
  }
  async save(id: string, actorId: string, fields: DealChange) {
    return toDeal(
      await this.txHost.tx.deal.update({
        where: { id },
        data: { ...dealData(fields), updatedById: actorId },
      }),
    );
  }
  async assertLinks(
    access: AccessContext,
    fields: DealFields,
    before?: DealRecord,
  ) {
    const db = this.txHost.tx;
    if (
      fields.clientId !== before?.clientId &&
      !(await assertClientLink(db, access, fields.clientId))
    ) {
      throw new DomainError('NOT_FOUND');
    }
    await assertSelectable(
      db.client,
      'CLIENT_NOT_AVAILABLE',
      [fields.clientId],
      [before?.clientId],
    );
    await assertSelectable(
      db.direction,
      'DIRECTION_NOT_AVAILABLE',
      [fields.directionId],
      [before?.directionId],
    );
    if (
      fields.contactId &&
      (fields.contactId !== before?.contactId ||
        fields.clientId !== before.clientId)
    ) {
      const contact = await db.clientContact.count({
        where: {
          id: fields.contactId,
          clientId: fields.clientId,
          isActive: true,
        },
      });
      if (!contact) throw new DomainError('CONTACT_NOT_AVAILABLE');
    }
  }
  async assertResponsible(userId: string, directionId: string | null) {
    const db = this.txHost.tx;
    // Та же блокировка, что у AccountChanges: выдача/отзыв роли не гоняется с назначением.
    // Ответственный — тот, кто ведёт сделки в её направлении, а не обладатель роли с кодом.
    await db.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    const found = await db.user.count({
      where: {
        id: userId,
        isActive: true,
        roles: { some: rolesGrantingWhere(P.DEAL_WRITE, directionId) },
      },
    });
    if (!found) throw new DomainError('DEAL_RESPONSIBLE_INVALID');
  }
  async lossReasonCode(id: string) {
    const reason = await this.txHost.tx.dealLossReason.findFirst({
      where: { id, isActive: true },
      select: { code: true },
    });
    if (!reason) throw new DomainError('DEAL_LOSS_REASON_REQUIRED');
    return reason.code;
  }
  async hasApprovedFinal({ id, approvedProposalId }: DealRecord) {
    return (
      approvedProposalId !== null &&
      (await this.txHost.tx.proposal.count({
        where: {
          id: approvedProposalId,
          dealId: id,
          kind: 'FINAL',
          status: 'APPROVED',
          sourceCalculation: { status: 'APPROVED', kind: 'CALCULATION' },
          confirmation: { isNot: null },
        },
      })) === 1
    );
  }
  async hasSentIndividual(dealId: string) {
    const db = this.txHost.tx;
    // locked_at ставит отправка: отказ клиента от КП её не отменяет
    const sent = await db.proposal.count({
      where: { dealId, kind: 'INDIVIDUAL', lockedAt: { not: null } },
    });
    if (sent > 0) return true;
    const external = await db.dealNote.count({
      where: { dealId, kind: 'EXTERNAL_DATA', stage: 'INDIVIDUAL_PROPOSAL' },
    });
    return external > 0;
  }
  async recordStage(
    before: DealRecord | null,
    after: DealRecord,
    actorId: string,
    at: Date,
    comment?: string,
  ) {
    await this.txHost.tx.dealStageHistory.create({
      data: {
        dealId: after.id,
        fromStage: before?.stage,
        toStage: after.stage,
        fromStatus: before?.status,
        toStatus: after.status,
        changedById: actorId,
        changedAt: at,
        comment,
      },
    });
  }
  labels(deals: readonly DealRecord[]) {
    return dealLabels(this.txHost.tx, deals);
  }
  async history(access: AccessContext, id: string, after?: string) {
    await this.get(access, id, P.DEAL_READ);
    const rows = await this.txHost.tx.dealStageHistory.findMany({
      where: { dealId: id, id: after ? { lt: BigInt(after) } : undefined },
      orderBy: { id: 'desc' },
      take: 51,
      include: { changedBy: { select: { fullName: true } } },
    });
    const items = rows.slice(0, 50).map(({ changedBy, ...row }) => ({
      ...row,
      id: row.id.toString(),
      changedByName: changedBy.fullName,
    }));
    return {
      items,
      nextCursor: rows.length > 50 ? (items.at(-1)?.id ?? null) : null,
    };
  }
}
function dealData<T extends Partial<DealFields>>(fields: T) {
  return {
    ...fields,
    expectedCloseOn:
      fields.expectedCloseOn && businessDateToUtc(fields.expectedCloseOn),
  };
}
function toDeal(row: Prisma.DealGetPayload<object>): DealRecord {
  return {
    ...row,
    amount: row.amount?.toFixed(2) ?? null,
    expectedCloseOn:
      row.expectedCloseOn && utcToBusinessDate(row.expectedCloseOn),
  };
}
