import { DomainError } from '../../../platform/errors/domain-error';
import { Money, MoneyDecimal } from '../../../platform/money/money';

export interface ContractLine {
  readonly source: 'SERVICE' | 'PACKAGE' | 'MANUAL';
  readonly serviceId?: string | null;
  readonly packageId?: string | null;
  readonly name: string;
  readonly billingType: 'MONTHLY' | 'ONE_TIME';
  readonly workUnitId?: string | null;
  readonly volume?: string | null;
  readonly quantity: string;
  readonly unitPrice: string;
}
export interface VersionFields {
  readonly templateVersionId?: string | null;
  readonly currency: string;
  readonly fxRateDate?: string | null;
  readonly discountAmount?: string;
  readonly startsOn?: string | null;
  readonly endsOn?: string | null;
  readonly periodLength?: number | null;
  readonly periodUnit?: 'MONTH' | 'DAY' | null;
  readonly externalUrl?: string | null;
  readonly items: readonly ContractLine[];
}
export function assertContractAmount(amount: Money): void {
  if (amount.isNegative() || amount.amount.gt('999999999999.99'))
    throw new DomainError('CONTRACT_AMOUNT_TOO_LARGE');
}
export function calculateContract(fields: VersionFields) {
  assertPeriod(fields);
  if (!fields.items.length) throw new DomainError('CONTRACT_ITEMS_REQUIRED');
  const items = fields.items.map((line, index) => {
    assertLine(line);
    const total = Money.of(line.unitPrice, fields.currency)
      .multiply(line.quantity)
      .round();
    assertContractAmount(total);
    return { ...line, lineNo: index + 1, totalPrice: total.toString() };
  });
  const gross = items.reduce(
    (sum, item) => sum.add(Money.of(item.totalPrice, fields.currency)),
    Money.zero(fields.currency),
  );
  const discount = Money.of(fields.discountAmount ?? '0', fields.currency);
  if (discount.isNegative() || discount.compareTo(gross) > 0)
    throw new DomainError('CONTRACT_DISCOUNT_INVALID');
  const total = gross.subtract(discount);
  assertContractAmount(total);
  return {
    items,
    amount: total.toString(),
    discountAmount: discount.toString(),
  };
}
function assertPeriod(fields: VersionFields) {
  const { startsOn, endsOn, periodLength, periodUnit } = fields;
  if (
    (startsOn && endsOn && startsOn > endsOn) ||
    (periodLength == null) !== (periodUnit == null) ||
    (periodLength != null &&
      (!Number.isInteger(periodLength) || periodLength <= 0))
  )
    throw new DomainError('CONTRACT_PERIOD_INVALID');
}
function assertLine(line: ContractLine) {
  const linked =
    line.source === 'SERVICE'
      ? !!line.serviceId && !line.packageId
      : line.source === 'PACKAGE'
        ? !!line.packageId && !line.serviceId
        : !line.serviceId && !line.packageId;
  if (
    !linked ||
    new MoneyDecimal(line.quantity).lte(0) ||
    Money.of(line.unitPrice).isNegative() ||
    (line.volume != null &&
      (!line.workUnitId || new MoneyDecimal(line.volume).lte(0)))
  )
    throw new DomainError('CONTRACT_ITEM_INVALID');
}
