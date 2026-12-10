import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { SalesFacade, type SalesDeal } from '../../sales';
import { assertCreation } from '../domain/contract-policy';
import { ContractAudit } from './contract-audit';
import { ContractRepository } from './contract.repository';
import type { CreateContract, ContractRecord } from './contracts.types';
import { DocumentNumbers } from './document-numbers';
import { proposalSnapshot, copySnapshot } from './snapshot-copy';

@Injectable()
export class CreateContractUseCase {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly sales: SalesFacade,
    private readonly contracts: ContractRepository,
    private readonly numbers: DocumentNumbers,
    private readonly audit: ContractAudit,
  ) {}
  execute(access: AccessContext, fields: CreateContract) {
    return this.txHost.withTransaction(async () => {
      const deal = await this.sales.claimDeal(
        access,
        fields.dealId,
        P.CONTRACT_WRITE,
      );
      const kind = fields.kind ?? 'CONTRACT';
      const parent = fields.parentContractId
        ? await this.contracts.get(
            access,
            fields.parentContractId,
            P.CONTRACT_WRITE,
          )
        : null;
      assertCreation(kind, deal, parent, deal.id);
      if (!deal.directionId) throw new DomainError('DEAL_DIRECTION_REQUIRED');
      if (parent)
        await this.contracts.claim(access, parent.id, P.CONTRACT_WRITE);
      const numbering = await this.numbering(parent, deal.directionId);
      const source = await this.source(
        access,
        deal,
        parent,
        fields.sourceProposalId,
      );
      const created = await this.contracts.create(access.userId, {
        dealId: deal.id,
        clientId: deal.clientId,
        kind,
        ...numbering,
        title: fields.title,
        parentContractId: parent?.id,
      });
      const initial = await this.contracts.createVersion(
        created,
        access.userId,
        source,
      );
      await this.audit.head(null, created);
      await this.audit.version(null, initial);
      return { contract: created, initialVersion: initial };
    });
  }
  private async numbering(parent: ContractRecord | null, directionId: string) {
    return parent
      ? this.numbers.appendix(
          parent.number,
          await this.contracts.nextAppendixNo(parent.id),
        )
      : { number: await this.numbers.next(directionId), appendixNo: undefined };
  }
  private async source(
    access: AccessContext,
    deal: SalesDeal,
    parent: ContractRecord | null,
    proposalId?: string,
  ) {
    return parent?.currentVersion && !proposalId
      ? copySnapshot(parent.currentVersion)
      : proposalSnapshot(
          await this.sales.approvedProposal(
            access,
            deal,
            proposalId,
            P.CONTRACT_WRITE,
          ),
        );
  }
}
