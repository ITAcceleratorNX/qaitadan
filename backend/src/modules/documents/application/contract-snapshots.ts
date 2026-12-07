import { Injectable } from '@nestjs/common';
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

@Injectable()
export class ContractSnapshots {
  constructor(
    private readonly catalog: CatalogSelection,
    private readonly rates: ExchangeRateSnapshots,
  ) {}
  async prepare(
    head: ContractHead,
    before: ContractSnapshot,
    fields: VersionFields,
  ): Promise<NewVersionSnapshot> {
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
