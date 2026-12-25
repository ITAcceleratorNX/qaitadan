import { requestFingerprint } from './request-fingerprint';

describe('requestFingerprint', () => {
  it('не зависит от порядка полей, в том числе вложенных', () => {
    expect(requestFingerprint({ a: 1, b: { c: '2', d: [3] } })).toBe(
      requestFingerprint({ b: { d: [3], c: '2' }, a: 1 }),
    );
  });

  it('пропущенное поле и undefined — одно и то же, null — другое значение', () => {
    expect(requestFingerprint({ a: 1, b: undefined })).toBe(
      requestFingerprint({ a: 1 }),
    );
    expect(requestFingerprint({ a: 1, b: null })).not.toBe(
      requestFingerprint({ a: 1 }),
    );
  });

  it('порядок элементов списка значим', () => {
    expect(requestFingerprint([1, 2])).not.toBe(requestFingerprint([2, 1]));
  });

  it('отличает число от строки и дату от пустого объекта', () => {
    expect(requestFingerprint({ a: 1 })).not.toBe(
      requestFingerprint({ a: '1' }),
    );
    expect(requestFingerprint(new Date('2026-12-01'))).not.toBe(
      requestFingerprint({}),
    );
  });

  it('у запроса без тела тоже есть отпечаток', () => {
    expect(requestFingerprint(undefined)).toMatch(/^[0-9a-f]{64}$/);
  });
});
