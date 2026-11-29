import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export const REQUEST_ID_HEADER = 'x-request-id';

/** Допускаем только безопасные идентификаторы от прокси: без переводов строк и мусора в логах. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,128}$/;

type RequestWithId = IncomingMessage & { id?: unknown };

/** requestId, уже назначенный запросу. */
export function getRequestId(req: IncomingMessage): string | undefined {
  const { id } = req as RequestWithId;
  return typeof id === 'string' ? id : undefined;
}

/**
 * Возвращает requestId запроса, назначая его при первом обращении: берёт X-Request-Id от
 * reverse proxy, если он корректный, иначе генерирует UUID. Логи (pino-http) и контекст
 * запроса (CLS) вызывают её независимо друг от друга и всегда получают один и тот же id.
 */
export function ensureRequestId(req: IncomingMessage): string {
  const existing = getRequestId(req);
  if (existing) return existing;

  const header = req.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(header) ? header[0] : header;
  const id =
    candidate && SAFE_REQUEST_ID.test(candidate) ? candidate : randomUUID();
  (req as RequestWithId).id = id;
  return id;
}
