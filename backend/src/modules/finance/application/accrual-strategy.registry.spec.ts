import { AccrualStrategyRegistry } from './accrual-strategy.registry';
import {
  FixedAccrualStrategy,
  ProjectAccrualStrategy,
  MixedAccrualStrategy,
  UnitAccrualStrategy,
  ManualAccrualStrategy,
  type PaymentScheme,
} from '../domain/accrual-strategy';
import { enumCodes } from '../../directory';
const strategies = () => [
  new FixedAccrualStrategy(),
  new ProjectAccrualStrategy(),
  new MixedAccrualStrategy(),
  new UnitAccrualStrategy(),
  new ManualAccrualStrategy(),
];
describe('Реестр схем оплаты', () => {
  it('каждая схема справочника имеет ровно одну стратегию', () => {
    const registry = new AccrualStrategyRegistry(strategies());
    for (const scheme of enumCodes('paymentScheme'))
      expect(registry.get(scheme).scheme).toBe(scheme);
  });
  it('пропущенная стратегия видна как доменная ошибка', () => {
    expect(() => new AccrualStrategyRegistry([]).get('FIXED')).toThrow();
  });
  it('не принимает дубли и неизвестные схемы', () => {
    expect(
      () =>
        new AccrualStrategyRegistry([
          ...strategies(),
          new FixedAccrualStrategy(),
        ]),
    ).toThrow('Duplicate');
    expect(() =>
      new AccrualStrategyRegistry(strategies()).get('UNKNOWN' as PaymentScheme),
    ).toThrow();
  });
});
