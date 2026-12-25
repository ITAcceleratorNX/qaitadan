import { MoneyDecimal } from '../../../../platform/money/money';
import type { LineChange } from './changes';
import { moneyText } from './money-text';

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
    : `к выплате ${difference.isNegative() ? '−' : '+'}${moneyText(difference)}`;
  return `Изменились исходные данные: строк — ${String(changes.length)}, ${payout}`;
}
