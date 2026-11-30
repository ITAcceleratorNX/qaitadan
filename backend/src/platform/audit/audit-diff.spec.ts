import { Prisma } from '@prisma/client';
import { diffChanges } from './audit-diff';

describe('diffChanges', () => {
  it('возвращает только изменившиеся поля и пропускает технические', () => {
    expect(
      diffChanges(
        { name: 'A', price: 1, updatedAt: new Date(1) },
        { name: 'B', price: 1, updatedAt: new Date(2) },
      ),
    ).toEqual({ name: { from: 'A', to: 'B' } });
  });

  it('описывает создание и удаление', () => {
    expect(diffChanges(null, { name: 'A' })).toEqual({
      name: { from: null, to: 'A' },
    });
    expect(diffChanges({ name: 'A' }, null)).toEqual({
      name: { from: 'A', to: null },
    });
  });

  it('никогда не пишет значения секретов, только факт изменения', () => {
    const changes = diffChanges(
      { passwordHash: 'old-hash' },
      { passwordHash: 'new-hash' },
    );

    expect(changes).toEqual({
      passwordHash: { from: '[REDACTED]', to: '[REDACTED]' },
    });
  });

  it('сохраняет точность Decimal, дат и bigint', () => {
    const changes = diffChanges(
      {},
      {
        amount: new Prisma.Decimal('99999999999.99'),
        at: new Date('2026-11-30T00:00:00.000Z'),
        big: 9007199254740993n,
        nested: { id: 1n },
      },
    );

    expect(changes).toEqual({
      amount: { from: null, to: '99999999999.99' },
      at: { from: null, to: '2026-11-30T00:00:00.000Z' },
      big: { from: null, to: '9007199254740993' },
      nested: { from: null, to: { id: '1' } },
    });
  });

  it('считает равные Decimal с разной записью одним значением', () => {
    expect(
      diffChanges(
        { amount: new Prisma.Decimal('10.00') },
        { amount: new Prisma.Decimal('10') },
      ),
    ).toEqual({});
  });
});
