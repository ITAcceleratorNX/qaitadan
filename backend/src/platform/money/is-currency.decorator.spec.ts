import { validateSync } from 'class-validator';
import { IsCurrency } from './is-currency.decorator';

class Dto {
  @IsCurrency()
  value!: unknown;
}

const errorsFor = (value: unknown) =>
  validateSync(Object.assign(new Dto(), { value }));

describe('IsCurrency', () => {
  it.each(['KZT', 'USD', 'EUR'])('принимает %s', (code) => {
    expect(errorsFor(code)).toEqual([]);
  });

  it.each(['USX', 'kzt', 'KZ', '', 398, null, undefined])(
    'отклоняет %p',
    (code) => {
      expect(errorsFor(code)[0]?.constraints?.isIn).toContain(
        'for example KZT',
      );
    },
  );
});
