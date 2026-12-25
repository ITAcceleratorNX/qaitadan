import { compare } from '../../shared/lib/decimal';
import { formatMoney } from '../../shared/lib/format';

export const isZero = (value: string) => compare(value, '0') === 0;

/** Ноль показываем чертой: в широкой таблице видны только настоящие суммы. */
export const amountOrDash = (value: string) =>
  isZero(value) ? <span className="muted-line">—</span> : formatMoney(value);
