import { validateSync } from 'class-validator';
import { IsForeignCurrency } from './is-foreign-currency.decorator';

class Dto {
  @IsForeignCurrency()
  value!: unknown;
}

const errorsFor = (value: unknown) =>
  validateSync(Object.assign(new Dto(), { value }));

describe('IsForeignCurrency', () => {
  it.each(['USD', 'EUR', 'RUB', 'CNY'])('принимает %s', (code) => {
    expect(errorsFor(code)).toEqual([]);
  });

  it.each(['KZT', 'USX', 'usd', 'US', '', 840, null, undefined])(
    'отклоняет %p',
    (code) => {
      // Список всех валют в тексте ошибки никому не нужен
      expect(errorsFor(code)[0]?.constraints?.isIn).toContain(
        'for example USD',
      );
    },
  );
});
