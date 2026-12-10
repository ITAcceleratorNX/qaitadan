import {
  calculatedProposal,
  type CalculatedScope,
} from './calculated-proposal';

const scope: CalculatedScope = {
  id: 'calculation',
  dealId: 'deal',
  status: 'APPROVED',
  price: '1800000',
  services: [
    {
      serviceId: 'service',
      name: 'Контент',
      billingType: 'MONTHLY',
      workUnitId: 'reels',
      volume: '4.5',
    },
  ],
};

describe('КП из расчёта', () => {
  it('переносит общую цену и объём без выдуманной стоимости каждой услуги', () => {
    const proposal = calculatedProposal('deal', scope, 'INDIVIDUAL');
    expect(proposal).toMatchObject({
      totalAmount: '1800000.00',
      sourceCalculationId: scope.id,
      currency: 'KZT',
      kind: 'INDIVIDUAL',
    });
    expect(proposal.items).toEqual([
      {
        ...scope.services[0],
        source: 'SERVICE',
        quantity: '1',
        unitPrice: '0.00',
        totalPrice: '0.00',
        lineNo: 1,
      },
    ]);
  });
  it.each(['DRAFT', 'SUPERSEDED'])('не принимает %s', (status) => {
    expect(() =>
      calculatedProposal('deal', { ...scope, status }, 'FINAL'),
    ).toThrow('CALCULATION_REQUIRED');
  });
  it('скрывает чужую сделку и не подменяет отсутствующую цену нулём', () => {
    expect(() => calculatedProposal('other', scope, 'FINAL')).toThrow();
    expect(() =>
      calculatedProposal('deal', { ...scope, price: null }, 'FINAL'),
    ).toThrow();
    expect(() =>
      calculatedProposal('deal', { ...scope, price: '0' }, 'FINAL'),
    ).toThrow();
    expect(() =>
      calculatedProposal('deal', { ...scope, services: [] }, 'FINAL'),
    ).toThrow();
  });
});
