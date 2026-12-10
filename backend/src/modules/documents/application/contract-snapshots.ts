import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import { businessDateToUtc } from '../../../platform/time/business-date';
import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { Money } from '../../../platform/money/money';
import { CatalogSelection, ExchangeRateSnapshots } from '../../directory';
import {
  assertContractAmount,
  calculateContract,
  type VersionFields,
} from '../domain/contract-snapshot';
import type {
  ContractHead,
  ContractSnapshot,
  NewVersionSnapshot,
} from './contracts.types';
import { ContractCommercialTerms } from './contract-commercial-terms';
import { assertCommercialMatch } from '../domain/commercial-terms';

@Injectable()
export class ContractSnapshots {
  constructor(
    private readonly catalog: CatalogSelection,
    private readonly rates: ExchangeRateSnapshots,
    private readonly commercial: ContractCommercialTerms,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async prepare(
    access: AccessContext,
    head: ContractHead,
    before: ContractSnapshot,
    fields: VersionFields,
  ): Promise<NewVersionSnapshot> {
    if (
      fields.templateVersionId &&
      fields.templateVersionId !== before.templateVersionId
    ) {
      if (
        !access.businessDate ||
        !(await this.txHost.tx.contractTemplate.count({
          where: {
            id: fields.templateVersionId,
            isActive: true,
            validFrom: { lte: businessDateToUtc(access.businessDate) },
            OR: [
              { validTo: null },
              { validTo: { gte: businessDateToUtc(access.businessDate) } },
            ],
          },
        }))
      )
        throw new DomainError('CONTRACT_TEMPLATE_INVALID');
    }
    await this.catalog.assertLinks(
      head.directionId,
      {
        serviceIds: fields.items.map((i) => i.serviceId),
        packageIds: fields.items.map((i) => i.packageId),
        workUnitIds: fields.items.map((i) => i.workUnitId),
      },
      {
        serviceIds: before.items.map((i) => i.serviceId),
        packageIds: before.items.map((i) => i.packageId),
        workUnitIds: before.items.map((i) => i.workUnitId),
      },
    );
    await this.catalog.assertQuantities(fields.items, before.items);
    const fxRate =
      fields.currency === before.currency &&
      (fields.fxRateDate ?? null) === before.fxRateDate
        ? before.fxRate
        : await this.rates.get(fields.currency, fields.fxRateDate);
    const calculated = calculateContract(fields);
    const source = await this.commercial.source(
      access,
      head,
      before.sourceProposalId,
      P.CONTRACT_WRITE,
    );
    if (source) {
      assertCommercialMatch(source, fields);
      calculated.amount = source.totalAmount;
    }
    assertContractAmount(
      Money.of(calculated.amount)
        .multiply(fxRate ?? '1')
        .round(),
    );
    return {
      ...fields,
      fxRate,
      sourceProposalId: before.sourceProposalId,
      ...calculated,
    };
  }
}
