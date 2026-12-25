import { compare } from '../../shared/lib/decimal';
import { formatMoney, signedMoney } from '../../shared/lib/format';

export const isZero = (value: string) => compare(value, '0') === 0;

/** Ноль показываем чертой: в широкой таблице видны только настоящие суммы. */
export const amountOrDash = (value: string) => {
  const sign = compare(value, '0');
  if (sign === 0) return <span className="muted-line">—</span>;
  return sign < 0 ? signedMoney(value) : formatMoney(value);
};
