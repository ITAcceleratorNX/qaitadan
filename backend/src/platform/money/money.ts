import Decimal from 'decimal.js';
import { DomainError } from '../errors/domain-error';

/**
 * Деньги (§11.5 плана): сумма всегда в паре с валютой, без float.
 *
 * Построено на decimal.js — том же движке, что внутри Prisma.Decimal, — чтобы домен
 * не зависел от Prisma. В Prisma значение передаётся строкой (toString) без потерь.
 * Промежуточные расчёты — в полной точности, округление ROUND_HALF_UP до копеек — в итоге.
 */
export const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type MoneyValue = Decimal.Value;

const CURRENCY_CODE = /^[A-Z]{3}$/;
export const BASE_CURRENCY = 'KZT';
const MINOR_UNITS = 2;

export class Money {
  private constructor(
    readonly amount: Decimal,
    readonly currency: string,
  ) {}

  static of(amount: MoneyValue, currency: string = BASE_CURRENCY): Money {
    if (!CURRENCY_CODE.test(currency)) {
      throw new RangeError(`Invalid ISO 4217 currency code: ${currency}`);
    }
    const value = new MoneyDecimal(amount);
    if (!value.isFinite()) {
      throw new RangeError('Money amount must be a finite number');
    }
    return new Money(value, currency);
  }

  static zero(currency: string = BASE_CURRENCY): Money {
    return Money.of(0, currency);
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount.plus(other.amount), this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount.minus(other.amount), this.currency);
  }

  /** Умножение на количество, ставку или долю (например, налог 0.03). */
  multiply(factor: MoneyValue): Money {
    return new Money(
      this.amount.times(new MoneyDecimal(factor)),
      this.currency,
    );
  }

  /** Деление на число (например, доля административных расходов). Делитель не может быть нулём. */
  divide(divisor: MoneyValue): Money {
    const value = new MoneyDecimal(divisor);
    if (value.isZero()) {
      throw new RangeError('Division of money by zero');
    }
    return new Money(this.amount.dividedBy(value), this.currency);
  }

  /** Округление до копеек (тиынов) по правилу ROUND_HALF_UP. */
  round(): Money {
    return new Money(
      this.amount.toDecimalPlaces(MINOR_UNITS, Decimal.ROUND_HALF_UP),
      this.currency,
    );
  }

  isZero(): boolean {
    return this.amount.isZero();
  }

  isNegative(): boolean {
    return this.amount.isNegative() && !this.amount.isZero();
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.amount.equals(other.amount);
  }

  compareTo(other: Money): -1 | 0 | 1 {
    this.assertSameCurrency(other);
    return this.amount.comparedTo(other.amount) as -1 | 0 | 1;
  }

  /** Сумма в формате API и БД: строка с двумя знаками после точки ("150000.00"). */
  toString(): string {
    return this.amount.toFixed(MINOR_UNITS, Decimal.ROUND_HALF_UP);
  }

  private assertSameCurrency(other: Money): void {
    if (other.currency !== this.currency) {
      throw new DomainError('CURRENCY_MISMATCH', {
        left: this.currency,
        right: other.currency,
      });
    }
  }
}
