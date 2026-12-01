import { createHash, randomBytes } from 'node:crypto';

/**
 * Refresh-токен: «id сессии.секрет». id нужен, чтобы найти сессию, даже если секрет уже
 * заменён: так обнаруживается повторное использование любого старого токена.
 */
const SECRET_BYTES = 32;
const TOKEN =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

export interface ParsedRefreshToken {
  readonly sessionId: string;
  readonly secretHash: string;
}

export function generateRefreshSecret(): string {
  return randomBytes(SECRET_BYTES).toString('base64url');
}

/** Секрет случайный и длинный (256 бит), поэтому быстрого SHA-256 достаточно. */
export function hashRefreshSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

export function formatRefreshToken(sessionId: string, secret: string): string {
  return `${sessionId}.${secret}`;
}

export function parseRefreshToken(token: unknown): ParsedRefreshToken | null {
  if (typeof token !== 'string') return null;
  const match = TOKEN.exec(token);
  const [, sessionId, secret] = match ?? [];
  if (!sessionId || !secret) return null;
  return { sessionId, secretHash: hashRefreshSecret(secret) };
}
