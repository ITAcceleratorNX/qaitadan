import { Money } from '../../../platform/money/money';
import {
  assertAmountFits,
  assertApprovable,
  assertDraft,
  calculateProposal,
  type ProposalLine,
} from './proposal';
const line = (fields: Partial<ProposalLine> = {}): ProposalLine => ({
  source: 'MANUAL',
  name: 'Услуга',
  billingType: 'MONTHLY',
  quantity: '1',
  unitPrice: '100',
  ...fields,
});

describe('Снимок и сумма КП', () => {
  it('округляет строки и вычитает скидку без float', () => {
    const result = calculateProposal(
      [
        line({ quantity: '3.333', unitPrice: '10.01' }),
        line({ quantity: '0.5', unitPrice: '0.01' }),
      ],
      'USD',
      '0.37',
    );
    expect(result.items.map((i) => i.totalPrice)).toEqual(['33.36', '0.01']);
    expect(result.totalAmount).toBe('33.00');
  });
  it('согласованная сумма помещается в numeric(14,2)', () => {
    expect(() => {
      assertAmountFits(Money.of('999999999999.99'));
    }).not.toThrow();
    expect(() => {
      assertAmountFits(Money.of('1000000000000'));
    }).toThrow();
    expect(() => {
      assertAmountFits(Money.of('-1'));
    }).toThrow();
  });
  it('нужны позиции и скидка в пределах суммы', () => {
    expect(() => calculateProposal([], 'KZT', '0')).toThrow();
    expect(() => calculateProposal([line()], 'KZT', '-1')).toThrow();
    expect(() => calculateProposal([line()], 'KZT', '101')).toThrow();
    expect(calculateProposal([line()], 'KZT', '100').totalAmount).toBe('0.00');
  });
  it.each<Partial<ProposalLine>>([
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
  ])('проверяет поля позиции: %j', (fields) => {
    expect(() => calculateProposal([line(fields)], 'KZT', '0')).toThrow();
  });
  it.each<Partial<ProposalLine>>([
    { source: 'SERVICE', serviceId: 's' },
    { source: 'PACKAGE', packageId: 'p' },
    { volume: '2', workUnitId: 'unit' },
    { volume: null },
  ])('принимает валидную позицию: %j', (fields) => {
    expect(calculateProposal([line(fields)], 'KZT', '0').totalAmount).toBe(
      '100.00',
    );
  });
  it('черновик можно править, согласовывать можно черновик и отправленное КП', () => {
    expect(() => {
      assertDraft('DRAFT');
    }).not.toThrow();
    expect(() => {
      assertDraft('SENT');
    }).toThrow();
    expect(() => {
      assertApprovable('DRAFT');
    }).not.toThrow();
    expect(() => {
      assertApprovable('SENT');
    }).not.toThrow();
    expect(() => {
      assertApprovable('APPROVED');
    }).toThrow();
  });
});
