import { DomainError } from '../../../platform/errors/domain-error';
import { Money, MoneyDecimal } from '../../../platform/money/money';

export type ProposalKind = 'GENERAL' | 'CALCULATION' | 'INDIVIDUAL' | 'FINAL';
export type ProposalStatus =
  'DRAFT' | 'SENT' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED';
export interface ProposalLine {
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
const MAX_AMOUNT = new MoneyDecimal('999999999999.99');

export function assertAmountFits(amount: Money): void {
  if (amount.isNegative() || amount.amount.greaterThan(MAX_AMOUNT))
    throw new DomainError('PROPOSAL_AMOUNT_TOO_LARGE');
}
/** Итог каждой строки округляется до тиынов; итог документа = сумма видимых строк − скидка. */
export function calculateProposal(
  lines: readonly ProposalLine[],
  currency: string,
  discount: string,
) {
  if (lines.length === 0) throw new DomainError('PROPOSAL_ITEMS_REQUIRED');
  const items = lines.map((line, index) => {
    assertLine(line);
    const total = Money.of(line.unitPrice, currency)
      .multiply(line.quantity)
      .round();
    assertAmountFits(total);
    return { ...line, lineNo: index + 1, totalPrice: total.toString() };
  });
  const gross = items.reduce(
    (sum, line) => sum.add(Money.of(line.totalPrice, currency)),
    Money.zero(currency),
  );
  const reduction = Money.of(discount, currency);
  if (reduction.isNegative() || reduction.compareTo(gross) > 0)
    throw new DomainError('PROPOSAL_DISCOUNT_INVALID');
  const total = gross.subtract(reduction);
  assertAmountFits(total);
  return {
    items,
    totalAmount: total.toString(),
    discountAmount: reduction.toString(),
  };
}
function assertLine(line: ProposalLine): void {
  const links =
    line.source === 'SERVICE'
      ? !!line.serviceId && !line.packageId
      : line.source === 'PACKAGE'
        ? !!line.packageId && !line.serviceId
        : !line.packageId && !line.serviceId;
  if (
    !links ||
    new MoneyDecimal(line.quantity).lte(0) ||
    Money.of(line.unitPrice).isNegative() ||
    (line.volume != null &&
      (!line.workUnitId || new MoneyDecimal(line.volume).lte(0)))
  ) {
    throw new DomainError('PROPOSAL_ITEM_INVALID');
  }
}
export function assertDraft(status: ProposalStatus): void {
  if (status !== 'DRAFT') throw new DomainError('PROPOSAL_LOCKED');
}
export function assertApprovable(status: ProposalStatus): void {
  if (status !== 'DRAFT' && status !== 'SENT')
    throw new DomainError('PROPOSAL_STATE_INVALID');
}
