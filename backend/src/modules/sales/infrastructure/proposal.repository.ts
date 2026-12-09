import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { Prisma } from '@prisma/client';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { claimVersion } from '../../../platform/records';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  ProposalRepository,
  type ProposalSnapshot,
} from '../application/proposal.repository';
import type {
  DealRecord,
  ProposalFields,
  ProposalRecord,
} from '../application/sales.types';
import type { ProposalStatus } from '../domain/proposal';
import { CatalogSelection, ExchangeRateSnapshots } from '../../directory';
import { dealsInScope } from './sales-scope';

const INCLUDE = { items: { orderBy: { lineNo: 'asc' } } } as const;
@Injectable()
export class PrismaProposalRepository extends ProposalRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly catalog: CatalogSelection,
    private readonly rates: ExchangeRateSnapshots,
  ) {
    super();
  }
  async get(access: AccessContext, id: string) {
    const row = await this.txHost.tx.proposal.findFirst({
      where: {
        id,
        kind: { not: 'CALCULATION' },
        deal: dealsInScope(access, P.DEAL_READ),
      },
      include: INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toProposal(row);
  }
  async list(dealId: string, page: PageRequest) {
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.proposal.findMany({
        where: { dealId, kind: { not: 'CALCULATION' } },
        include: INCLUDE,
        orderBy: { versionNo: 'desc' },
        ...pageWindow(page),
      }),
      db.proposal.count({ where: { dealId, kind: { not: 'CALCULATION' } } }),
    ]);
    return toPage(rows.map(toProposal), total, page);
  }
  async claim(id: string, version: number) {
    await claimVersion(this.txHost.tx.proposal, id, version);
  }
  async create(dealId: string, actorId: string, fields: ProposalSnapshot) {
    const db = this.txHost.tx;
    // Сделка уже заблокирована use case: max+1 сериализован, UNIQUE — последний рубеж.
    const last = await db.proposal.aggregate({
      where: { dealId },
      _max: { versionNo: true },
    });
    return toProposal(
      await db.proposal.create({
        data: {
          ...snapshotData(fields),
          dealId,
          versionNo: (last._max.versionNo ?? 0) + 1,
          createdById: actorId,
          updatedById: actorId,
        },
        include: INCLUDE,
      }),
    );
  }
  async update(id: string, actorId: string, fields: ProposalSnapshot) {
    await this.txHost.tx.proposalItem.deleteMany({ where: { proposalId: id } });
    return toProposal(
      await this.txHost.tx.proposal.update({
        where: { id },
        data: { ...snapshotData(fields), updatedById: actorId },
        include: INCLUDE,
      }),
    );
  }
  async setStatus(
    id: string,
    actorId: string,
    status: ProposalStatus,
    at: Date,
  ) {
    const current = await this.txHost.tx.proposal.findUniqueOrThrow({
      where: { id },
      select: { lockedAt: true },
    });
    return toProposal(
      await this.txHost.tx.proposal.update({
        where: { id },
        data: {
          status,
          lockedAt:
            status === 'SENT' || status === 'APPROVED'
              ? (current.lockedAt ?? at)
              : undefined,
          updatedById: actorId,
          ...(status === 'APPROVED'
            ? { approvedAt: at, approvedById: actorId }
            : {}),
        },
        include: INCLUDE,
      }),
    );
  }
  async supersede(id: string) {
    await this.txHost.tx.proposal.update({
      where: { id },
      data: { status: 'SUPERSEDED' },
    });
  }
  async assertLinks(
    fields: ProposalFields,
    deal: DealRecord,
    before?: ProposalRecord,
  ) {
    await this.catalog.assertLinks(
      deal.directionId,
      {
        serviceIds: fields.items.map((i) => i.serviceId),
        packageIds: fields.items.map((i) => i.packageId),
        workUnitIds: fields.items.map((i) => i.workUnitId),
      },
      before && {
        serviceIds: before.items.map((i) => i.serviceId),
        packageIds: before.items.map((i) => i.packageId),
        workUnitIds: before.items.map((i) => i.workUnitId),
      },
    );
    await this.catalog.assertQuantities(fields.items, before?.items);
  }

  exchangeRate(currency: string, on: string | null | undefined) {
    return this.rates.get(currency, on);
  }
}
function snapshotData({
  items,
  fxRateDate,
  validUntil,
  ...fields
}: ProposalSnapshot) {
  return {
    ...fields,
    fxRateDate: fxRateDate && businessDateToUtc(fxRateDate),
    validUntil: validUntil && businessDateToUtc(validUntil),
    items: {
      create: items.map(
        ({
          source,
          serviceId,
          packageId,
          name,
          billingType,
          workUnitId,
          volume,
          quantity,
          unitPrice,
          lineNo,
          totalPrice,
        }) => ({
          source,
          serviceId,
          packageId,
          name,
          billingType,
          workUnitId,
          volume,
          quantity,
          unitPrice,
          lineNo,
          totalPrice,
        }),
      ),
    },
  };
}
function toProposal(
  row: Prisma.ProposalGetPayload<{ include: typeof INCLUDE }>,
): ProposalRecord {
  return {
    ...row,
    totalAmount: row.totalAmount.toFixed(2),
    discountAmount: row.discountAmount.toFixed(2),
    fxRate: row.fxRate?.toString() ?? null,
    fxRateDate: row.fxRateDate && utcToBusinessDate(row.fxRateDate),
    validUntil: row.validUntil && utcToBusinessDate(row.validUntil),
    items: row.items.map((item) => ({
      ...item,
      quantity: item.quantity.toString(),
      volume: item.volume?.toString() ?? null,
      unitPrice: item.unitPrice.toFixed(2),
      totalPrice: item.totalPrice.toFixed(2),
    })),
  };
}
