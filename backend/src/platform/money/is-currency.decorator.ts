import { IsIn } from 'class-validator';

/** Коды ISO 4217: их список и регистр знает сама платформа. */
export const CURRENCIES: readonly string[] = Intl.supportedValuesOf('currency');

/** Код валюты, включая тенге: опечатка вроде USX не создаст несуществующую валюту. */
export function IsCurrency(): PropertyDecorator {
  return IsIn(CURRENCIES, {
    message: '$property must be an ISO 4217 currency code, for example KZT',
  });
}
