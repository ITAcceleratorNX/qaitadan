import type { PageRequest } from '../../../platform/http/page';
import type {
  ContractKind,
  ContractStatus,
  VersionStatus,
} from '../domain/contract-policy';
import type { ContractLine, VersionFields } from '../domain/contract-snapshot';

export interface CreateContract {
  readonly dealId: string;
  readonly kind?: ContractKind;
  readonly parentContractId?: string | null;
  readonly sourceProposalId?: string;
  readonly title?: string | null;
}
export interface ContractFilter extends PageRequest {
  readonly q?: string;
  readonly dealId?: string;
  readonly clientId?: string;
  readonly directionId?: string;
  readonly status?: ContractStatus;
  readonly kind?: ContractKind;
}
export interface ContractHead {
  readonly clientName?: string;
  readonly dealTitle?: string;
  readonly id: string;
  readonly dealId: string;
  readonly clientId: string;
  readonly directionId: string | null;
  readonly responsibleUserId: string;
  readonly number: string;
  readonly title: string | null;
  readonly kind: ContractKind;
  readonly parentContractId: string | null;
  readonly appendixNo: number | null;
  readonly status: ContractStatus;
  readonly currentVersionId: string | null;
  readonly signedById: string | null;
  readonly signedOn: string | null;
  readonly signedDocumentUrl: string | null;
  readonly version: number;
  readonly createdById: string | null;
  readonly updatedById: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
export interface ContractSnapshot extends VersionFields {
  readonly id: string;
  readonly contractId: string;
  readonly dealId: string;
  readonly versionNo: number;
  readonly status: VersionStatus;
  readonly sourceProposalId: string | null;
  readonly fxRate: string | null;
  readonly fxRateDate: string | null;
  readonly amount: string;
  readonly discountAmount: string;
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly periodLength: number | null;
  readonly periodUnit: 'MONTH' | 'DAY' | null;
  readonly externalUrl: string | null;
  readonly lockedAt: Date | null;
  readonly approvedAt: Date | null;
  readonly version: number;
  readonly createdById: string | null;
  readonly updatedById: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly items: readonly (ContractLine & {
    readonly id: string;
    readonly lineNo: number;
    readonly totalPrice: string;
  })[];
}
export interface VersionRecord extends ContractSnapshot {
  readonly contract: ContractHead;
}
export interface ContractRecord extends ContractHead {
  readonly currentVersion: ContractSnapshot | null;
}
export interface NewVersionSnapshot extends VersionFields {
  readonly amount: string;
  readonly fxRate: string | null;
  readonly discountAmount: string;
  readonly sourceProposalId?: string | null;
  readonly items: readonly (ContractLine & {
    readonly lineNo: number;
    readonly totalPrice: string;
  })[];
}
export interface ContractChange {
  readonly title?: string | null;
  readonly status?: ContractStatus;
  readonly number?: string;
  readonly currentVersionId?: string | null;
  readonly signedById?: string;
  readonly signedOn?: string;
  readonly signedDocumentUrl?: string;
}
export interface ContractDecision {
  readonly version: number;
  readonly decision: 'APPROVED' | 'REJECTED';
  readonly bothPartiesAgreed?: boolean;
  readonly comment?: string | null;
}

/** Публичные поля журнала решений. */
export interface ContractApprovalRecord {
  readonly id: string;
  readonly contractVersionId: string;
  readonly approverUserId: string;
  /** Роль, в качестве которой принято решение. */
  readonly approverRoleId: string;
  /** Название роли на момент решения: роль потом могут переименовать. */
  readonly approverRoleName: string;
  readonly decision: 'PENDING' | 'APPROVED' | 'REJECTED';
  readonly comment: string | null;
  readonly decidedAt: Date | null;
  readonly createdAt: Date;
}
export interface DocumentRecord {
  readonly id: string;
  readonly type: string;
  readonly fileName: string;
  readonly mimeType: string | null;
  readonly sizeBytes: number | null;
  readonly uploadedAt: Date;
  readonly createdAt: Date;
  readonly dealId: string | null;
  readonly contractId: string | null;
  readonly contractVersionId: string | null;
}
/** Строка «Ожидают запуска»: подписанный договор без проекта и подписи сделки. */
export interface AwaitingLaunch {
  readonly contract: ContractRecord;
  readonly dealNumber: number;
  readonly dealTitle: string;
  readonly clientName: string;
}
