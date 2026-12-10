import type { Prisma } from '@prisma/client';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import type {
  ContractHead,
  ContractSnapshot,
  NewVersionSnapshot,
} from '../application/contracts.types';

export const HEAD_INCLUDE = {
  deal: { select: { directionId: true, responsibleUserId: true, title: true } },
  client: { select: { name: true } },
} as const;
export const SNAPSHOT_INCLUDE = {
  items: { orderBy: { lineNo: 'asc' } },
} as const;
export const CONTRACT_INCLUDE = {
  ...HEAD_INCLUDE,
  currentVersion: { include: SNAPSHOT_INCLUDE },
} as const;
export const VERSION_INCLUDE = {
  ...SNAPSHOT_INCLUDE,
  contract: { include: HEAD_INCLUDE },
} as const;
export function toHead({
  deal,
  client,
  ...row
}: Prisma.ContractGetPayload<{ include: typeof HEAD_INCLUDE }>): ContractHead {
  return {
    ...row,
    directionId: deal.directionId,
    responsibleUserId: deal.responsibleUserId,
    clientName: client.name,
    dealTitle: deal.title,
    signedOn: row.signedOn && utcToBusinessDate(row.signedOn),
  };
}
export function toSnapshot(
  row: Prisma.ContractVersionGetPayload<{ include: typeof SNAPSHOT_INCLUDE }>,
): ContractSnapshot {
  return {
    ...row,
    amount: row.amount.toFixed(2),
    discountAmount: row.discountAmount.toFixed(2),
    fxRate: row.fxRate?.toString() ?? null,
    fxRateDate: row.fxRateDate && utcToBusinessDate(row.fxRateDate),
    startsOn: row.startsOn && utcToBusinessDate(row.startsOn),
    endsOn: row.endsOn && utcToBusinessDate(row.endsOn),
    items: row.items.map((item) => ({
      ...item,
      quantity: item.quantity.toString(),
      volume: item.volume?.toString() ?? null,
      unitPrice: item.unitPrice.toFixed(2),
      totalPrice: item.totalPrice.toFixed(2),
    })),
  };
}
export function toContract(
  row: Prisma.ContractGetPayload<{ include: typeof CONTRACT_INCLUDE }>,
) {
  return {
    ...toHead(row),
    currentVersion: row.currentVersion && toSnapshot(row.currentVersion),
  };
}
export function toVersion(
  row: Prisma.ContractVersionGetPayload<{ include: typeof VERSION_INCLUDE }>,
) {
  return { ...toSnapshot(row), contract: toHead(row.contract) };
}
export function versionData({
  items,
  fxRateDate,
  startsOn,
  endsOn,
  ...fields
}: NewVersionSnapshot) {
  return {
    ...fields,
    fxRateDate: fxRateDate && businessDateToUtc(fxRateDate),
    startsOn: startsOn && businessDateToUtc(startsOn),
    endsOn: endsOn && businessDateToUtc(endsOn),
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
