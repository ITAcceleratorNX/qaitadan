import { Money } from '../../../platform/money/money';

interface PricedItem {
  readonly quantity: string;
  readonly unitPrice: string;
}

/** Сумма позиций для справки: цена пакета задаётся отдельно и от неё не зависит. */
export function itemsTotal(items: readonly PricedItem[]): Money {
  return items
    .reduce(
      (total, { quantity, unitPrice }) =>
        total.add(Money.of(unitPrice).multiply(quantity)),
      Money.zero(),
    )
    .round();
}
