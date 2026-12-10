import type { PageRequest } from '../../../platform/http/page';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext, Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { SalesFacade } from '../../sales';
import { ContractRepository } from './contract.repository';
import { DocumentsFacade, type DocumentDeal } from './documents.facade';
import { ReturnDealUseCase } from './return-deal.use-case';
@Injectable()
export class DocumentsFacadeImpl extends DocumentsFacade {
  constructor(
    private readonly sales: SalesFacade,
    private readonly contracts: ContractRepository,
    private readonly returning: ReturnDealUseCase,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  claimProjectDeal(
    access: AccessContext,
    id: string,
    projectId: string,
    permission: Permission,
  ) {
    return this.sales.claimProjectDeal(access, id, projectId, permission);
  }
  claimDeal(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ) {
    return this.sales.claimDeal(access, id, permission, version);
  }
  awaitingLaunch(
    access: AccessContext,
    permission: Permission,
    page: PageRequest,
  ) {
    return this.contracts.awaitingLaunch(access, permission, page);
  }
  readDeal(access: AccessContext, id: string, permission: Permission) {
    return this.sales.readDeal(access, id, permission);
  }
  signedContract(
    access: AccessContext,
    dealId: string,
    permission: Permission,
  ) {
    return this.contracts.signedForDeal(access, dealId, permission);
  }
  async signedVersion(
    access: AccessContext,
    id: string,
    dealId: string,
    permission: Permission,
  ) {
    const row = await this.contracts.getVersion(access, id, permission);
    if (
      row.dealId !== dealId ||
      !row.contract.signedOn ||
      row.contract.currentVersionId !== id ||
      row.status !== 'APPROVED'
    )
      throw new DomainError('PROJECT_SIGNED_CONTRACT_REQUIRED');
    return row;
  }
  completeReturn(access: AccessContext, before: DocumentDeal, comment: string) {
    if (!this.txHost.isTransactionActive())
      throw new Error('Returning documents requires an active transaction');
    return this.returning.complete(access, before, comment);
  }
}
