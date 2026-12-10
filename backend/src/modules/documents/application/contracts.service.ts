import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Clock } from '../../../platform/time/clock';
import { toBusinessDate } from '../../../platform/time/business-date';
import { ContractArtifacts } from './contract-artifacts';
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
import { ContractCommercialTerms } from './contract-commercial-terms';

@Injectable()
export class ContractsService {
  constructor(
    private readonly locks: ContractLocks,
    private readonly contracts: ContractRepository,
    private readonly audit: ContractAudit,
    private readonly sales: SalesFacade,
    private readonly signed: ContractSignedHook,
    private readonly commercial: ContractCommercialTerms,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly artifacts: ContractArtifacts,
    private readonly clock: Clock,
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
   * Подписание. Задание запуска проекта пишется в той же транзакции (`contract_launches`),
   * после фиксации Projects обрабатывает его сразу (ADR-27). Подпись от итога запуска не
   * зависит: незавершённое задание повторяет фоновый обработчик или «Повторить запуск».
   */
  async sign(
    access: AccessContext,
    id: string,
    version: number,
    signedOn: string,
    signedDocumentId: string,
  ) {
    const contract = await this.signContract(
      access,
      id,
      version,
      signedOn,
      signedDocumentId,
    );
    if (contract.kind !== 'CONTRACT') return contract;
    await this.signed.notify({ dealId: contract.dealId, contractId: id });
    return this.contracts.get(access, id, P.CONTRACT_READ);
  }
  private async signContract(
    access: AccessContext,
    id: string,
    version: number,
    signedOn: string,
    signedDocumentId: string,
  ) {
    const existing = await this.contracts.get(access, id, P.CONTRACT_SIGN);
    if (
      existing.status === 'SIGNED' &&
      existing.signedOn === signedOn &&
      existing.signedDocumentUrl ===
        `/api/v1/private-files/${signedDocumentId}/download`
    )
      return this.contracts.get(access, id, P.CONTRACT_READ);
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
        await this.commercial.assert(access, before, current, P.CONTRACT_SIGN);
        await this.artifacts.requireFiles(current.id);
        const file = await this.txHost.tx.document.findFirst({
          where: {
            id: signedDocumentId,
            contractVersionId: current.id,
            type: 'SIGNED',
            mimeType: 'application/pdf',
            content: { isNot: null },
          },
        });
        if (
          !file ||
          !current.startsOn ||
          !current.endsOn ||
          signedOn > toBusinessDate(this.clock.now()) ||
          Money.of(current.amount).compareTo(Money.zero()) <= 0
        )
          throw new DomainError('CONTRACT_SIGNING_INCOMPLETE');
        const amountKzt = Money.of(current.amount)
          .multiply(current.fxRate ?? '1')
          .round();
        assertContractAmount(amountKzt);
        const after = await this.contracts.save(id, access.userId, {
          status: 'SIGNED',
          signedById: access.userId,
          signedOn,
          signedDocumentUrl: `/api/v1/private-files/${signedDocumentId}/download`,
        });
        if (before.kind === 'CONTRACT') {
          await this.sales.markSigned(access, deal, amountKzt.toString());
          await this.txHost.tx.contractLaunch.upsert({
            where: { contractId: id },
            create: {
              contractId: id,
              dealId: deal.id,
              contractVersionId: current.id,
              actorId: access.userId,
            },
            update: {},
          });
        }
        await this.audit.head(before, after);
        return this.contracts.get(access, id, P.CONTRACT_READ);
      },
    );
  }
}
