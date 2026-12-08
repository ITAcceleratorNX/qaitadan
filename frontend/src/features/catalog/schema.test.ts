import {
  packageSchema,
  packageValues,
  serviceBody,
  serviceSchema,
  serviceValues,
} from './schema';

describe('catalog forms', () => {
  it('оставляет пустую цену null, явный ноль отправляет строкой', () => {
    const values = { ...serviceValues(null), name: 'Услуга' };
    expect(serviceSchema.safeParse(values).success).toBe(true);
    expect(serviceBody(values).unitPrice).toBeNull();
    expect(serviceBody({ ...values, unitPrice: '0' }).unitPrice).toBe('0');
  });
  it('не разрешает пакет только из ручных строк или повторение услуги', () => {
    const values = packageValues(null);
    const item = {
      ...values.items[0],
      source: 'MANUAL' as const,
      name: 'Строка',
      unitPrice: '0',
    };
    expect(
      packageSchema.safeParse({ ...values, name: 'Пакет', items: [item] })
        .success,
    ).toBe(false);
    const catalog = {
      ...item,
      source: 'CATALOG' as const,
      serviceId: 'service',
    };
    expect(
      packageSchema.safeParse({ ...values, name: 'Пакет', items: [catalog] })
        .success,
    ).toBe(true);
    expect(
      packageSchema.safeParse({
        ...values,
        name: 'Пакет',
        items: [catalog, catalog],
      }).success,
    ).toBe(false);
  });
});
