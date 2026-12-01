import { IsIn } from 'class-validator';
import { CURRENCIES } from './is-currency.decorator';
import { BASE_CURRENCY } from './money';

const FOREIGN_CURRENCIES = CURRENCIES.filter((code) => code !== BASE_CURRENCY);

/** Код иностранной валюты, то есть любой, кроме тенге. */
export function IsForeignCurrency(): PropertyDecorator {
  return IsIn(FOREIGN_CURRENCIES, {
    message: `$property must be an ISO 4217 currency code other than ${BASE_CURRENCY}, for example USD`,
  });
}
