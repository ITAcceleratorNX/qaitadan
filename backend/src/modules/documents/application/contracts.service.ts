import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { SalesFacade } from '../../sales';
import { DomainError } from '../../../platform/errors/domain-error';
import { Money } from '../../../platform/money/money';
import { assertCanSign, assertUnsigned } from '../domain/contract-policy';
import { assertContractAmount } from '../domain/contract-snapshot';
import { ContractAudit } from './contract-audit';
import { ContractSignedHook } from './contract-signed-hook';
import { ContractLocks } from './contract-locks';
import { ContractRepository } from './contract.repository';

@Injectable()
export class ContractsService {
  constructor(
    private readonly locks: ContractLocks,
    private readonly contracts: ContractRepository,
    private readonly audit: ContractAudit,
    private readonly sales: SalesFacade,
    private readonly signed: ContractSignedHook,
  ) {}
  updateTitle(
    access: AccessContext,
    id: string,
    version: number,
    title: string | null,
  ) {
    return this.locks.withContract(
      access,
      id,
      P.CONTRACT_WRITE,
      version,
      async (before) => {
        assertUnsigned(before);
        const after = await this.contracts.save(id, access.userId, { title });
        await this.audit.head(before, after);
        return this.contracts.get(access, id, P.CONTRACT_READ);
      },
    );
  }
  correctNumber(
    access: AccessContext,
    id: string,
    version: number,
    number: string,
  ) {
    return this.locks.withContract(
      access,
      id,
      P.CONTRACT_NUMBER_WRITE,
      version,
      async (before) => {
        assertUnsigned(before);
        const after = await this.contracts.save(id, access.userId, { number });
        await this.audit.head(before, after);
        return this.contracts.get(access, id, P.CONTRACT_READ);
      },
    );
  }
  /**
   * Подписание. Для основного договора после фиксации — сигнал запуска проекта (ADR-27):
   * его итог возвращается вместе с договором, но подпись от него не зависит.
   */
  async sign(
    access: AccessContext,
    id: string,
    version: number,
    signedOn: string,
    signedDocumentUrl: string,
  ) {
    const contract = await this.signContract(
      access,
      id,
      version,
      signedOn,
      signedDocumentUrl,
    );
    const projectLaunch =
      contract.kind === 'CONTRACT' && contract.currentVersionId
        ? await this.signed.notify(access, {
            dealId: contract.dealId,
            contractId: contract.id,
            contractVersionId: contract.currentVersionId,
            signedById: access.userId,
            signedOn,
          })
        : null;
    return { contract, projectLaunch };
  }
  private signContract(
    access: AccessContext,
    id: string,
    version: number,
    signedOn: string,
    signedDocumentUrl: string,
  ) {
    return this.locks.withContract(
      access,
      id,
      P.CONTRACT_SIGN,
      version,
      async (before, deal) => {
        assertCanSign(before, before.currentVersion);
        const latest = await this.contracts.lastVersion(
          access,
          id,
          P.CONTRACT_SIGN,
        );
        if (latest.id !== before.currentVersionId)
          throw new DomainError('CONTRACT_APPROVAL_REQUIRED');
        const current = before.currentVersion;
        // assertCanSign проверяет наличие; явная проверка сохраняет сужение типа.
        if (!current)
          throw new Error('Approved current contract version is missing');
        const amountKzt = Money.of(current.amount)
          .multiply(current.fxRate ?? '1')
          .round();
        assertContractAmount(amountKzt);
        const after = await this.contracts.save(id, access.userId, {
          status: 'SIGNED',
          signedById: access.userId,
          signedOn,
          signedDocumentUrl,
        });
        if (before.kind === 'CONTRACT')
          await this.sales.markSigned(access, deal, amountKzt.toString());
        await this.audit.head(before, after);
        return this.contracts.get(access, id, P.CONTRACT_READ);
      },
    );
  }
}
