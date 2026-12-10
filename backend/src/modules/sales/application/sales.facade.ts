import type { AccessContext, Permission } from '../../../access/policy';
import type { DealRecord, ProposalRecord } from './sales.types';

/** Публичная граница продаж. Запись выполняется в транзакции вызывающего use case-а. */
export abstract class SalesFacade {
  abstract claimWorkDeal(
    access: AccessContext,
    id: string,
    anchor: import('../../../access/policy').WorkAnchor,
  ): Promise<void>;
  abstract claimProjectDeal(
    access: AccessContext,
    id: string,
    projectId: string,
    permission: Permission,
  ): Promise<DealRecord>;
  abstract readDeal(
    access: AccessContext,
    id: string,
    permission: Permission,
  ): Promise<DealRecord>;
  abstract claimDeal(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ): Promise<DealRecord>;
  abstract approvedProposal(
    access: AccessContext,
    deal: DealRecord,
    proposalId?: string,
    permission?: Permission,
  ): Promise<ProposalRecord>;
  abstract markSigned(
    access: AccessContext,
    deal: DealRecord,
    amountKzt: string,
  ): Promise<void>;
  abstract returnToProposal(
    access: AccessContext,
    deal: DealRecord,
    comment: string,
  ): Promise<DealRecord>;
}
