import type {
  AccessContext,
  Permission,
  RoleRef,
} from '../../../access/policy';
import type { Page, PageRequest } from '../../../platform/http/page';
import type { ContractKind, VersionStatus } from '../domain/contract-policy';
import type {
  AwaitingLaunch,
  ContractApprovalRecord,
  DocumentRecord,
  ContractChange,
  ContractDecision,
  ContractFilter,
  ContractHead,
  ContractRecord,
  NewVersionSnapshot,
  VersionRecord,
} from './contracts.types';

export abstract class ContractRepository {
  abstract awaitingLaunch(
    access: AccessContext,
    permission: Permission,
    page: PageRequest,
  ): Promise<Page<AwaitingLaunch>>;
  abstract signedForDeal(
    access: AccessContext,
    dealId: string,
    permission: Permission,
  ): Promise<ContractRecord>;
  abstract list(
    access: AccessContext,
    filter: ContractFilter,
  ): Promise<Page<ContractRecord>>;
  abstract get(
    access: AccessContext,
    id: string,
    permission: Permission,
  ): Promise<ContractRecord>;
  abstract getVersion(
    access: AccessContext,
    id: string,
    permission: Permission,
  ): Promise<VersionRecord>;
  abstract versions(
    access: AccessContext,
    contractId: string,
    page: PageRequest,
  ): Promise<Page<VersionRecord>>;
  abstract approvals(
    access: AccessContext,
    versionId: string,
    page: PageRequest,
  ): Promise<Page<ContractApprovalRecord>>;
  abstract documents(
    access: AccessContext,
    page: PageRequest,
  ): Promise<Page<DocumentRecord>>;
  abstract claim(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ): Promise<void>;
  abstract claimVersion(id: string, version: number): Promise<void>;
  abstract create(
    actorId: string,
    fields: {
      dealId: string;
      clientId: string;
      kind: ContractKind;
      number: string;
      title?: string | null;
      parentContractId?: string | null;
      appendixNo?: number;
    },
  ): Promise<ContractHead>;
  abstract save(
    id: string,
    actorId: string,
    fields: ContractChange,
  ): Promise<ContractHead>;
  abstract nextAppendixNo(parentId: string): Promise<number>;
  abstract createVersion(
    contract: ContractHead,
    actorId: string,
    snapshot: NewVersionSnapshot,
  ): Promise<VersionRecord>;
  abstract lastVersion(
    access: AccessContext,
    contractId: string,
    permission?: Permission,
  ): Promise<VersionRecord>;
  abstract replaceVersion(
    id: string,
    actorId: string,
    snapshot: NewVersionSnapshot,
  ): Promise<VersionRecord>;
  abstract setVersionStatus(
    id: string,
    actorId: string,
    status: VersionStatus,
    at: Date,
  ): Promise<void>;
  abstract recordDecision(
    id: string,
    actorId: string,
    role: RoleRef,
    decision: ContractDecision,
    at: Date,
  ): Promise<{ id: string }>;
  abstract unsignedForDeal(
    access: AccessContext,
    dealId: string,
  ): Promise<ContractHead[]>;
  abstract hasSignedForDeal(dealId: string): Promise<boolean>;
}
