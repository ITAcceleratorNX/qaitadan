import { DomainError } from '../../../platform/errors/domain-error';
import { Money } from '../../../platform/money/money';

/** Публичный состав расчёта: цена относится ко всему проекту, не к отдельным услугам. */
export interface CalculatedScope {
  readonly id: string;
  readonly dealId: string;
  readonly status: string;
  readonly price: string | null;
  readonly services: readonly {
    readonly serviceId: string;
    readonly name: string;
    readonly billingType: 'MONTHLY' | 'ONE_TIME';
    readonly workUnitId: string | null;
    readonly volume: string | null;
  }[];
}

export function calculatedProposal(
  dealId: string,
  calculation: CalculatedScope,
  kind: 'INDIVIDUAL' | 'FINAL',
) {
  if (calculation.dealId !== dealId) throw new DomainError('NOT_FOUND');
  if (calculation.status !== 'APPROVED' || !calculation.price)
    throw new DomainError('CALCULATION_REQUIRED');
  if (
    Money.of(calculation.price).compareTo(Money.zero()) <= 0 ||
    !calculation.services.length
  )
    throw new DomainError('CALCULATION_INCOMPLETE');
  return {
    kind,
    sourceCalculationId: calculation.id,
    currency: 'KZT',
    fxRate: null,
    discountAmount: '0.00',
    totalAmount: Money.of(calculation.price).toString(),
    items: calculation.services.map((service, index) => ({
      ...service,
      source: 'SERVICE' as const,
      quantity: '1',
      unitPrice: '0.00',
      totalPrice: '0.00',
      lineNo: index + 1,
    })),
  };
}
