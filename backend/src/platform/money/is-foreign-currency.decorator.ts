import { IsIn } from 'class-validator';
import { BASE_CURRENCY } from './money';

/** Коды ISO 4217, кроме тенге: их список и регистр знает сама платформа. */
const FOREIGN_CURRENCIES = Intl.supportedValuesOf('currency').filter(
  (code) => code !== BASE_CURRENCY,
);

/** Код иностранной валюты: опечатка вроде USX не создаст несуществующую валюту. */
export function IsForeignCurrency(): PropertyDecorator {
  return IsIn(FOREIGN_CURRENCIES, {
    message: `$property must be an ISO 4217 currency code other than ${BASE_CURRENCY}, for example USD`,
  });
}
