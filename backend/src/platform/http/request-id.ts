import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export const REQUEST_ID_HEADER = 'x-request-id';

/** Допускаем только безопасные идентификаторы от прокси: без переводов строк и мусора в логах. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,128}$/;

/** Берёт X-Request-Id от reverse proxy, если он корректный, иначе генерирует новый UUID. */
export function resolveRequestId(req: IncomingMessage): string {
  const header = req.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(header) ? header[0] : header;
  return candidate && SAFE_REQUEST_ID.test(candidate)
    ? candidate
    : randomUUID();
}

/** requestId, уже назначенный запросу (pino-http кладёт его в req.id). */
export function getRequestId(req: IncomingMessage): string | undefined {
  const { id } = req as IncomingMessage & { id?: unknown };
  return typeof id === 'string' ? id : undefined;
}
