import { itemsTotal } from './package-total';

describe('itemsTotal', () => {
  it('складывает количество × цену без ошибок float', () => {
    const items = [
      { quantity: '3', unitPrice: '0.10' },
      { quantity: '1', unitPrice: '0.20' },
    ];

    // 3 * 0.1 + 0.2 на float — 0.5000000000000001
    expect(itemsTotal(items).toString()).toBe('0.50');
  });

  it('округляет только итог, а не каждую позицию', () => {
    const item = { quantity: '0.50', unitPrice: '0.01' };

    expect(itemsTotal([item, item]).toString()).toBe('0.01');
  });

  it('точно считает самые большие суммы', () => {
    expect(
      itemsTotal([
        { quantity: '1', unitPrice: '999999999999.99' },
        { quantity: '1', unitPrice: '999999999999.99' },
      ]).toString(),
    ).toBe('1999999999999.98');
  });

  it('без позиций — ноль', () => {
    expect(itemsTotal([]).toString()).toBe('0.00');
  });
});
