import type { AccessContext, Permission } from '../../../access/policy';
import type { SalesDeal } from '../../sales';
import type { ContractRecord, VersionRecord } from './contracts.types';
export type DocumentDeal = SalesDeal;
/** Сквозные сценарии Projects открывают транзакцию и сначала блокируют сделку. */
export abstract class DocumentsFacade {
  abstract claimProjectDeal(
    access: AccessContext,
    id: string,
    projectId: string,
    permission: Permission,
  ): Promise<DocumentDeal>;
  abstract claimDeal(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ): Promise<DocumentDeal>;
  abstract readDeal(
    access: AccessContext,
    id: string,
    permission: Permission,
  ): Promise<DocumentDeal>;
  abstract signedContract(
    access: AccessContext,
    dealId: string,
    permission: Permission,
  ): Promise<ContractRecord>;
  abstract signedVersion(
    access: AccessContext,
    id: string,
    dealId: string,
    permission: Permission,
  ): Promise<VersionRecord>;
  abstract completeReturn(
    access: AccessContext,
    before: DocumentDeal,
    comment: string,
  ): Promise<DocumentDeal>;
}
