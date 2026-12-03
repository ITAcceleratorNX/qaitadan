import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext, Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { SalesFacade, type SalesDeal } from '../../sales';
import { ContractRepository } from './contract.repository';
import type { ContractRecord, VersionRecord } from './contracts.types';

/** Единый порядок записи: сделка → договор → версия → позиции/решение. */
@Injectable()
export class ContractLocks {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly sales: SalesFacade,
    private readonly contracts: ContractRepository,
  ) {}
  async withContract<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number | undefined,
    run: (contract: ContractRecord, deal: SalesDeal) => Promise<T>,
  ): Promise<T> {
    const reference = await this.contracts.get(access, id, permission);
    return this.txHost.withTransaction(async () => {
      const deal = await this.sales.claimDeal(
        access,
        reference.dealId,
        permission,
      );
      await this.contracts.claim(access, id, permission, version);
      const contract = await this.contracts.get(access, id, permission);
      if (contract.dealId !== deal.id)
        throw new DomainError('CONCURRENT_MODIFICATION');
      return run(contract, deal);
    });
  }
  async withVersion<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number,
    run: (current: VersionRecord, head: ContractRecord) => Promise<T>,
  ): Promise<T> {
    const reference = await this.contracts.getVersion(access, id, permission);
    return this.withContract(
      access,
      reference.contractId,
      permission,
      undefined,
      async (head) => {
        await this.contracts.claimVersion(id, version);
        const current = await this.contracts.getVersion(access, id, permission);
        if (current.contractId !== head.id)
          throw new DomainError('CONCURRENT_MODIFICATION');
        return run(current, head);
      },
    );
  }
}
