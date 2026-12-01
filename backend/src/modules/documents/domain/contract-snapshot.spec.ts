import { Money } from '../../../platform/money/money';
import {
  assertContractAmount,
  calculateContract,
  type ContractLine,
  type VersionFields,
} from './contract-snapshot';
const line = (fields: Partial<ContractLine> = {}): ContractLine => ({
  source: 'MANUAL',
  name: 'Снимок',
  billingType: 'MONTHLY',
  quantity: '1',
  unitPrice: '100',
  ...fields,
});
const fields = (extra: Partial<VersionFields> = {}): VersionFields => ({
  currency: 'KZT',
  items: [line()],
  ...extra,
});

describe('Фиксированные строки и сроки договора', () => {
  it('считает видимые строки и скидку без float', () => {
    const result = calculateContract(
      fields({
        items: [
          line({ quantity: '3.333', unitPrice: '10.01' }),
          line({ quantity: '0.5', unitPrice: '0.01' }),
        ],
        discountAmount: '0.37',
      }),
    );
    expect(result.items.map((i) => i.totalPrice)).toEqual(['33.36', '0.01']);
    expect(result.amount).toBe('33.00');
  });
  it('отвергает пустой состав, отрицательную и избыточную скидку, слишком большую сумму', () => {
    expect(() => calculateContract(fields({ items: [] }))).toThrow();
    expect(() => calculateContract(fields({ discountAmount: '-1' }))).toThrow();
    expect(() =>
      calculateContract(fields({ discountAmount: '101' })),
    ).toThrow();
    expect(calculateContract(fields()).amount).toBe('100.00');
    expect(calculateContract(fields({ discountAmount: '100' })).amount).toBe(
      '0.00',
    );
    expect(() => {
      assertContractAmount(Money.of('999999999999.99'));
    }).not.toThrow();
    expect(() => {
      assertContractAmount(Money.of('-1'));
    }).toThrow();
    expect(() => {
      assertContractAmount(Money.of('1000000000000'));
    }).toThrow();
  });
  it.each<Partial<VersionFields>>([
    { startsOn: '2026-12-02', endsOn: '2026-12-01' },
    { periodLength: 2 },
    { periodUnit: 'MONTH' },
    { periodLength: 0, periodUnit: 'DAY' },
    { periodLength: 1.5, periodUnit: 'MONTH' },
  ])('проверяет даты и пару длительности: %j', (extra) => {
    expect(() => calculateContract(fields(extra))).toThrow();
  });
  it.each<Partial<VersionFields>>([
    {},
    { startsOn: '2026-12-01' },
    { endsOn: '2026-12-01' },
    {
      startsOn: '2026-12-01',
      endsOn: '2026-12-01',
      periodLength: 1,
      periodUnit: 'DAY',
    },
    { periodLength: null, periodUnit: null },
  ])('принимает корректный период: %j', (extra) => {
    expect(() => calculateContract(fields(extra))).not.toThrow();
  });
  it.each<Partial<ContractLine>>([
    { source: 'SERVICE' },
    { source: 'SERVICE', serviceId: 's', packageId: 'p' },
    { source: 'PACKAGE' },
    { source: 'PACKAGE', serviceId: 's', packageId: 'p' },
    { serviceId: 's' },
    { packageId: 'p' },
    { quantity: '0' },
    { quantity: '-1' },
    { unitPrice: '-1' },
    { volume: '1' },
    { volume: '0', workUnitId: 'unit' },
    { volume: '-1', workUnitId: 'unit' },
  ])('проверяет источник, количество и объём: %j', (extra) => {
    expect(() => calculateContract(fields({ items: [line(extra)] }))).toThrow();
  });
  it.each<Partial<ContractLine>>([
    { source: 'SERVICE', serviceId: 's' },
    { source: 'PACKAGE', packageId: 'p' },
    { volume: '2', workUnitId: 'unit' },
    { volume: null },
  ])('принимает валидную строку: %j', (extra) => {
    expect(calculateContract(fields({ items: [line(extra)] })).amount).toBe(
      '100.00',
    );
  });
});
