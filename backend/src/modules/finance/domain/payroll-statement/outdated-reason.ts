import { MoneyDecimal } from '../../../../platform/money/money';
import type { LineChange } from './changes';

/** На сколько изменится выплата, если принять эти изменения. */
export const changesDifference = (changes: readonly LineChange[]) =>
  changes
    .reduce((sum, { difference }) => sum.plus(difference), new MoneyDecimal(0))
    .toFixed(2);

/** Запись истории о возврате в черновик: что изменилось после отправки. */
export function outdatedReason(changes: readonly LineChange[]): string {
  if (!changes.length)
    return 'Изменились основания начислений, суммы остались прежними';
  const difference = new MoneyDecimal(changesDifference(changes));
  const payout = difference.isZero()
    ? 'сумма к выплате прежняя'
    : `к выплате ${signed(difference)} ₸`;
  return `Изменились исходные данные: строк — ${String(changes.length)}, ${payout}`;
}

function signed(value: InstanceType<typeof MoneyDecimal>): string {
  const [whole = '', cents = ''] = value.abs().toFixed(2).split('.');
  const grouped = whole.replace(/\B(?=(?:\d{3})+$)/g, '\u00a0');
  return `${value.isNegative() ? '−' : '+'}${grouped},${cents}`;
}
