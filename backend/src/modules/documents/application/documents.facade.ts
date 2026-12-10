import type { AccessContext, Permission } from '../../../access/policy';
import type { SalesDeal } from '../../sales';
import type { Page, PageRequest } from '../../../platform/http/page';
import type {
  AwaitingLaunch,
  ContractRecord,
  VersionRecord,
} from './contracts.types';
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
  abstract awaitingLaunch(
    access: AccessContext,
    permission: Permission,
    page: PageRequest,
  ): Promise<Page<AwaitingLaunch>>;
  abstract completeReturn(
    access: AccessContext,
    before: DocumentDeal,
    comment: string,
  ): Promise<DocumentDeal>;
}
