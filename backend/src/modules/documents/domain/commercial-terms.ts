import { DomainError } from '../../../platform/errors/domain-error';
import { Money, MoneyDecimal } from '../../../platform/money/money';
import type { ContractLine } from './contract-snapshot';

interface CommercialTerms {
  readonly currency: string;
  readonly amount?: string;
  readonly discountAmount?: string;
  readonly items: readonly ContractLine[];
}

/** Для КП с общей ценой проекта строки описывают объёмы, а не распределение стоимости. */
export function assertCommercialMatch(
  source: CommercialTerms & { readonly amount: string },
  candidate: CommercialTerms,
) {
  if (
    candidate.currency !== source.currency ||
    (candidate.amount !== undefined &&
      !Money.of(candidate.amount).equals(Money.of(source.amount))) ||
    !Money.of(candidate.discountAmount ?? '0').equals(
      Money.of(source.discountAmount ?? '0'),
    ) ||
    JSON.stringify(scope(source.items)) !==
      JSON.stringify(scope(candidate.items))
  )
    throw new DomainError('CONTRACT_COMMERCIAL_MISMATCH');
}

function scope(items: readonly ContractLine[]) {
  return items
    .map((item) =>
      JSON.stringify([
        item.source,
        item.serviceId ?? null,
        item.packageId ?? null,
        item.name,
        item.billingType,
        item.workUnitId ?? null,
        item.volume == null ? null : new MoneyDecimal(item.volume).toString(),
        new MoneyDecimal(item.quantity).toString(),
        Money.of(item.unitPrice).toString(),
      ]),
    )
    .sort();
}
