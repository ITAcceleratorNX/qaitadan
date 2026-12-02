import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { SalesFacade, type SalesDeal } from '../../sales';
import { ContractAudit } from './contract-audit';
import { ContractRepository } from './contract.repository';

/** ТЗ №2 №26: переход и закрытие неподписанных договоров атомарны. */
@Injectable()
export class ReturnDealUseCase {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly sales: SalesFacade,
    private readonly contracts: ContractRepository,
    private readonly audit: ContractAudit,
  ) {}
  execute(access: AccessContext, id: string, version: number, comment: string) {
    return this.txHost.withTransaction(async () => {
      const before = await this.sales.claimDeal(
        access,
        id,
        P.DEAL_WRITE,
        version,
      );
      return this.complete(access, before, comment);
    });
  }
  async complete(access: AccessContext, before: SalesDeal, comment: string) {
    if (await this.contracts.hasSignedForDeal(before.id))
      throw new DomainError('DEAL_LOSS_NOT_ALLOWED');
    for (const contract of await this.contracts.unsignedForDeal(
      access,
      before.id,
    )) {
      await this.contracts.claim(access, contract.id, P.DEAL_WRITE);
      const after = await this.contracts.save(contract.id, access.userId, {
        status: 'TERMINATED',
      });
      await this.audit.head(contract, after);
    }
    return this.sales.returnToProposal(access, before, comment);
  }
}
