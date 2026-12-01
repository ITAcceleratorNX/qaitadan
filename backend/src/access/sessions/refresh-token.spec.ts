import {
  formatRefreshToken,
  generateRefreshSecret,
  hashRefreshSecret,
  parseRefreshToken,
} from './refresh-token';

const SESSION_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('Refresh-токен', () => {
  it('содержит id сессии и секрет из 256 бит; секреты не повторяются', () => {
    const [first, second] = [generateRefreshSecret(), generateRefreshSecret()];

    expect(Buffer.from(first, 'base64url')).toHaveLength(32);
    expect(first).not.toBe(second);
    expect(parseRefreshToken(formatRefreshToken(SESSION_ID, first))).toEqual({
      sessionId: SESSION_ID,
      secretHash: hashRefreshSecret(first),
    });
  });

  it.each([
    undefined,
    null,
    '',
    42,
    { toString: () => `${SESSION_ID}.${'a'.repeat(43)}` },
    SESSION_ID,
    `${SESSION_ID}.`,
    `${SESSION_ID}.${'a'.repeat(42)}`,
    `${SESSION_ID}.${'a'.repeat(44)}`,
    `${SESSION_ID}.${'a'.repeat(42)}'`,
    `${SESSION_ID.slice(1)}.${'a'.repeat(43)}`,
    `${SESSION_ID}.${'a'.repeat(43)}\n`,
  ])('не разбирает некорректное значение: %j', (value) => {
    expect(parseRefreshToken(value)).toBeNull();
  });
});
