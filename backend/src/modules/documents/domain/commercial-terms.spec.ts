import { assertCommercialMatch } from './commercial-terms';
import type { ContractLine } from './contract-snapshot';

const item: ContractLine = {
  source: 'SERVICE',
  serviceId: 's',
  name: 'Контент',
  billingType: 'MONTHLY',
  workUnitId: 'reels',
  volume: '4.5',
  quantity: '1',
  unitPrice: '0',
};
const source = { currency: 'KZT', amount: '1800000', items: [item] };

describe('Коммерческие условия договора из расчётного КП', () => {
  it('сравнивает общую цену, не сумму нулевых цен строк, и нормализует десятичные объёмы', () => {
    expect(() => {
      assertCommercialMatch(source, {
        ...source,
        amount: '1800000.00',
        items: [{ ...item, volume: '4.500' }],
      });
    }).not.toThrow();
  });
  it.each([
    { amount: '0' },
    { currency: 'USD' },
    { discountAmount: '1' },
    { items: [] },
    { items: [{ ...item, volume: '5' }] },
    { items: [{ ...item, unitPrice: '1800000' }] },
  ])('блокирует расхождение %j', (change) => {
    expect(() => {
      assertCommercialMatch(source, { ...source, ...change });
    }).toThrow('CONTRACT_COMMERCIAL_MISMATCH');
  });
});
