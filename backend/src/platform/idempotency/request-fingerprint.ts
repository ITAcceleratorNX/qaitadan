import { createHash } from 'node:crypto';

/**
 * Отпечаток данных: тела запроса или результата расчёта. Порядок полей и пропущенные
 * необязательные поля его не меняют: то же самое вправе собрать иначе.
 */
export function requestFingerprint(body: unknown): string {
  return (
    createHash('sha256')
      // В массиве: у запроса без тела JSON.stringify иначе вернул бы undefined
      .update(JSON.stringify([canonical(body)]))
      .digest('hex')
  );
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== 'object' || value instanceof Date)
    return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => [key, canonical(item)]),
  );
}
