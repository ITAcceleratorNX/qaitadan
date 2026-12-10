import { type AccessContext, P } from '../../../access/policy';
import { Money } from '../../../platform/money/money';
import type {
  ContractHead,
  ContractRecord,
  ContractSnapshot,
  VersionRecord,
} from '../application/contracts.types';

const canReadFull = (access: AccessContext, head: ContractHead) =>
  access.allows(P.CONTRACT_READ, head.directionId, {
    RESPONSIBLE: head.responsibleUserId === access.userId,
  });
export function presentSnapshot(
  access: AccessContext,
  version: ContractSnapshot,
  head: ContractHead,
) {
  const basic = {
    id: version.id,
    contractId: version.contractId,
    versionNo: version.versionNo,
    status: version.status,
    startsOn: version.startsOn,
    endsOn: version.endsOn,
    periodLength: version.periodLength,
    periodUnit: version.periodUnit,
    version: version.version,
  };
  const full = canReadFull(access, head);
  return {
    ...basic,
    ...(full ? fullVersionFields(version) : {}),
    items: version.items.map((item) => ({
      id: item.id,
      lineNo: item.lineNo,
      name: item.name,
      billingType: item.billingType,
      workUnitId: item.workUnitId ?? null,
      volume: item.volume ?? null,
      quantity: item.quantity,
      ...(full
        ? {
            source: item.source,
            serviceId: item.serviceId ?? null,
            packageId: item.packageId ?? null,
            unitPrice: item.unitPrice,
            totalPrice: item.totalPrice,
          }
        : {}),
    })),
  };
}
export function presentVersion(access: AccessContext, record: VersionRecord) {
  return presentSnapshot(access, record, record.contract);
}
export function presentContract(
  access: AccessContext,
  head: ContractHead | ContractRecord,
) {
  const basic = {
    id: head.id,
    number: head.number,
    kind: head.kind,
    status: head.status,
    directionId: head.directionId,
    parentContractId: head.parentContractId,
    appendixNo: head.appendixNo,
    currentVersionId: head.currentVersionId,
    version: head.version,
  };
  return {
    ...basic,
    ...(canReadFull(access, head)
      ? {
          clientId: head.clientId,
          clientName: head.clientName,
          dealTitle: head.dealTitle,
          dealId: head.dealId,
          title: head.title,
          signedOn: head.signedOn,
          signedById: head.signedById,
          signedDocumentUrl: head.signedDocumentUrl,
          createdAt: head.createdAt,
          updatedAt: head.updatedAt,
          createdById: head.createdById,
          updatedById: head.updatedById,
        }
      : {}),
    ...('currentVersion' in head
      ? {
          currentVersion:
            head.currentVersion &&
            presentSnapshot(access, head.currentVersion, head),
        }
      : {}),
  };
}

function fullVersionFields(version: ContractSnapshot) {
  return {
    dealId: version.dealId,
    sourceProposalId: version.sourceProposalId,
    templateVersionId: version.templateVersionId ?? null,
    currency: version.currency,
    fxRate: version.fxRate,
    fxRateDate: version.fxRateDate,
    amount: version.amount,
    amountKzt: Money.of(version.amount)
      .multiply(version.fxRate ?? '1')
      .toString(),
    discountAmount: version.discountAmount,
    externalUrl: version.externalUrl,
    lockedAt: version.lockedAt,
    approvedAt: version.approvedAt,
    createdAt: version.createdAt,
    updatedAt: version.updatedAt,
    createdById: version.createdById,
    updatedById: version.updatedById,
  };
}
