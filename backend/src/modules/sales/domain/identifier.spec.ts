import { assertIdentifier, isValidIdentifier } from './identifier';

/** Оба цикла, оба остатка 10, и ошибка последнего разряда. Значения синтетические. */
describe('Контрольная сумма БИН/ИИН', () => {
  const checksum = (first: string, weights: number[]) =>
    Array.from(first).reduce(
      (sum, digit, index) =>
        sum + (digit.charCodeAt(0) - 48) * (weights[index] ?? 0),
      0,
    ) % 11;
  it('принимает оба цикла и отвергает повторный остаток 10', () => {
    const first = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const second = [3, 4, 5, 6, 7, 8, 9, 10, 11, 1, 2];
    const seen = new Set<string>();
    for (let n = 1; n < 300; n += 1) {
      const prefix = n.toString().padStart(11, '0');
      const a = checksum(prefix, first);
      const b = checksum(prefix, second);
      const control = a === 10 ? b : a;
      seen.add(a === 10 ? (b === 10 ? 'invalid' : 'second') : 'first');
      expect(
        isValidIdentifier(`${prefix}${control === 10 ? 0 : control}`),
      ).toBe(control !== 10);
    }
    expect([...seen].sort()).toEqual(['first', 'invalid', 'second']);
  });
  it.each(['000000000000', '123', '12345678901a', '123456789012'])(
    'отвергает %s',
    (value) => {
      expect(isValidIdentifier(value)).toBe(false);
      expect(() => {
        assertIdentifier(value);
      }).toThrow();
    },
  );
  it('идентификатор можно не указывать', () => {
    expect(() => {
      assertIdentifier(null);
    }).not.toThrow();
    expect(() => {
      assertIdentifier(undefined);
    }).not.toThrow();
  });
});
