import { Injectable } from '@nestjs/common';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import type { ContractHead, VersionRecord } from './contracts.types';

@Injectable()
export class ContractAudit {
  constructor(private readonly audit: AuditWriter) {}
  head(before: ContractHead | null, after: ContractHead) {
    return this.audit.recordChange({
      entityType: 'Contract',
      entityId: after.id,
      before: before && headState(before),
      after: headState(after),
    });
  }
  version(before: VersionRecord | null, after: VersionRecord) {
    return this.audit.recordChange({
      entityType: 'ContractVersion',
      entityId: after.id,
      before: before && versionState(before),
      after: versionState(after),
    });
  }
  decision(
    id: string,
    versionId: string,
    approverUserId: string,
    decision: string,
    comment?: string | null,
  ) {
    return this.audit.record({
      entityType: 'ContractApproval',
      entityId: id,
      action: 'CREATE',
      changes: {
        contractVersionId: { from: null, to: versionId },
        approverUserId: { from: null, to: approverUserId },
        decision: { from: null, to: decision },
        comment: { from: null, to: comment ?? null },
      },
    });
  }
}
function headState(head: ContractHead) {
  return {
    dealId: head.dealId,
    clientId: head.clientId,
    number: head.number,
    title: head.title,
    kind: head.kind,
    parentContractId: head.parentContractId,
    appendixNo: head.appendixNo,
    status: head.status,
    currentVersionId: head.currentVersionId,
    signedById: head.signedById,
    signedOn: head.signedOn,
    signedDocumentUrl: head.signedDocumentUrl,
  };
}
function versionState({ contract, ...snapshot }: VersionRecord) {
  return { ...snapshot, contractId: contract.id };
}
