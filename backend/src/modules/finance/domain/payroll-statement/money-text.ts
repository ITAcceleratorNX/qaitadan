import {
  MoneyDecimal,
  type MoneyValue,
} from '../../../../platform/money/money';

/** «6 666,67 ₸» — для записей истории: их читает человек. */
export function moneyText(value: MoneyValue): string {
  const [whole = '', cents = ''] = new MoneyDecimal(value)
    .abs()
    .toFixed(2)
    .split('.');
  return `${whole.replace(/\B(?=(?:\d{3})+$)/g, '\u00a0')},${cents} ₸`;
}
