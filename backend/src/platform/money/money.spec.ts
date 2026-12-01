import { validateSync } from 'class-validator';
import { DomainError } from '../errors/domain-error';
import { IsMoney } from './is-money.decorator';
import { Money } from './money';

function thrownBy(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('expected the action to throw');
}

describe('Money', () => {
  it('складывает без ошибок float: 0.1 + 0.2 = 0.30', () => {
    expect(Money.of('0.1').add(Money.of('0.2')).toString()).toBe('0.30');
  });

  it('округляет до копеек по ROUND_HALF_UP только при явном round()', () => {
    const value = Money.of('10.005');

    expect(value.amount.toString()).toBe('10.005');
    expect(value.round().toString()).toBe('10.01');
    expect(Money.of('0.125').round().toString()).toBe('0.13');
    expect(Money.of('-0.125').round().toString()).toBe('-0.13');
  });

  it('считает контрольный пример юнит-экономики из Excel (§7.2 плана) до копейки', () => {
    const check = Money.of('1800000');
    const fot = Money.of('802500');
    const tax = check.multiply('0.03');
    const adminShare = check.multiply('4400000').divide('12800000');
    const margin = check.subtract(fot).subtract(tax).subtract(adminShare);

    expect(tax.round().toString()).toBe('54000.00');
    expect(adminShare.round().toString()).toBe('618750.00');
    expect(margin.round().toString()).toBe('324750.00');
  });

  it('запрещает смешивать валюты', () => {
    const kzt = Money.of('100');
    const usd = Money.of('1', 'USD');

    expect(() => kzt.add(usd)).toThrow(DomainError);
    expect(thrownBy(() => kzt.compareTo(usd))).toMatchObject({
      code: 'CURRENCY_MISMATCH',
    });
  });

  it('проверяет код валюты и запрещает деление на ноль', () => {
    expect(() => Money.of('1', 'kzt')).toThrow(RangeError);
    expect(() => Money.of('Infinity')).toThrow(RangeError);
    expect(() => Money.of('1').divide(0)).toThrow(RangeError);
  });

  it('сравнивает суммы', () => {
    expect(Money.of('5.00').equals(Money.of('5'))).toBe(true);
    expect(Money.of('5').compareTo(Money.of('7'))).toBe(-1);
    expect(Money.zero().isZero()).toBe(true);
    expect(Money.of('-1').isNegative()).toBe(true);
    expect(Money.of('-0').isNegative()).toBe(false);
  });
});

class PriceDto {
  @IsMoney()
  price!: string;
}

class AdjustmentDto {
  @IsMoney({ allowNegative: true })
  amount!: string;
}

function errorsFor(dto: object): number {
  return validateSync(dto).length;
}

describe('@IsMoney', () => {
  it.each(['0', '150000', '150000.5', '150000.50', '999999999999.99'])(
    'принимает %s',
    (price) => {
      expect(errorsFor(Object.assign(new PriceDto(), { price }))).toBe(0);
    },
  );

  it.each(['-1', '1.234', '1e5', '0x10', '', ' 10', '1000000000000', '10,5'])(
    'отклоняет %p',
    (price) => {
      expect(errorsFor(Object.assign(new PriceDto(), { price }))).toBe(1);
    },
  );

  it('отклоняет число вместо строки', () => {
    expect(errorsFor(Object.assign(new PriceDto(), { price: 150000 }))).toBe(1);
  });

  it('с allowNegative принимает отрицательную сумму (сторно)', () => {
    expect(
      errorsFor(Object.assign(new AdjustmentDto(), { amount: '-500.00' })),
    ).toBe(0);
  });
});
