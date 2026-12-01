import { DomainError } from '../../../platform/errors/domain-error';

export type ContractKind = 'CONTRACT' | 'APPENDIX';
export type ContractStatus =
  'DRAFT' | 'ON_APPROVAL' | 'SIGNED' | 'COMPLETED' | 'TERMINATED';
export type VersionStatus =
  'DRAFT' | 'ON_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED';
export interface ContractState {
  readonly kind: ContractKind;
  readonly status: ContractStatus;
}
export function assertUnsigned(contract: ContractState): void {
  if (contract.status !== 'DRAFT' && contract.status !== 'ON_APPROVAL')
    throw new DomainError('CONTRACT_STATE_INVALID');
}
export function assertDraft(status: VersionStatus): void {
  if (status !== 'DRAFT') throw new DomainError('CONTRACT_VERSION_LOCKED');
}
export function assertDecision(
  status: VersionStatus,
  decision: 'APPROVED' | 'REJECTED',
  comment?: string | null,
): void {
  if (status !== 'ON_APPROVAL')
    throw new DomainError('CONTRACT_VERSION_STATE_INVALID');
  if (decision === 'REJECTED' && !comment?.trim())
    throw new DomainError('CONTRACT_REJECTION_REASON_REQUIRED');
}
export function assertCanSign(
  contract: ContractState,
  current: { readonly status: VersionStatus } | null,
): void {
  assertUnsigned(contract);
  if (contract.status !== 'ON_APPROVAL' || current?.status !== 'APPROVED')
    throw new DomainError('CONTRACT_APPROVAL_REQUIRED');
}
export function assertCreation(
  kind: ContractKind,
  deal: { readonly stage: string; readonly status: string },
  parent: (ContractState & { readonly dealId: string }) | null,
  dealId: string,
): void {
  if (kind === 'CONTRACT') {
    if (parent || deal.stage !== 'CONTRACT_APPROVAL' || deal.status !== 'OPEN')
      throw new DomainError('CONTRACT_DEAL_STAGE_INVALID');
  } else if (
    !parent ||
    parent.kind !== 'CONTRACT' ||
    parent.status !== 'SIGNED' ||
    parent.dealId !== dealId ||
    deal.status !== 'WON'
  ) {
    throw new DomainError('CONTRACT_PARENT_INVALID');
  }
}
export function appendixNumber(parentNumber: string, number: number): string {
  const result = `${parentNumber}/${number}`;
  if (result.length > 100) throw new DomainError('CONTRACT_NUMBER_TOO_LONG');
  return result;
}

export function assertCanCreateVersion(status: VersionStatus): void {
  if (status !== 'APPROVED' && status !== 'REJECTED')
    throw new DomainError('CONTRACT_VERSION_STATE_INVALID');
}
