import { Module } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig } from '../config/app-config';
import { REQUEST_ID_HEADER, ensureRequestId } from '../http/request-id';

/** Поля, которые никогда не попадают в логи (§11.10): токены, cookie, пароли. */
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.accessToken',
  '*.refreshToken',
  '*.oneTimePassword',
  '*.currentPassword',
  '*.newPassword',
  '*.token',
];

const HEALTH_PATH = /^\/api\/v\d+\/health(\/|$)/;

/**
 * Кто выполнил запрос — для строки лога. request.user заполняет access/ (AccessContext),
 * от которого platform не зависит, поэтому совпадение полей проверяет request-logging.int-spec.ts.
 */
export function requestUserId(req: object): string | undefined {
  const { user } = req as { user?: { userId?: unknown } };
  return typeof user?.userId === 'string' ? user.userId : undefined;
}

/** Адрес без параметров: в них бывает поиск по фамилии или email. */
export function requestPath(url: unknown): string | undefined {
  return typeof url === 'string' ? url.split('?', 1)[0] : undefined;
}

/**
 * Структурные JSON-логи (pino, ADR-16): одна строка на событие, у каждой строки запроса —
 * requestId и userId. Тела запросов не логируются: в них зарплаты и контакты клиентов.
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          level: config.env.LOG_LEVEL,
          genReqId: (req: IncomingMessage, res: ServerResponse) => {
            const id = ensureRequestId(req);
            res.setHeader(REQUEST_ID_HEADER, id);
            return id;
          },
          customProps: (req: IncomingMessage) => {
            const userId = requestUserId(req);
            return userId ? { userId } : {};
          },
          customLogLevel: (
            _req: IncomingMessage,
            res: ServerResponse,
            error?: Error,
          ) => {
            if (error || res.statusCode >= 500) return 'error';
            if (res.statusCode >= 400) return 'warn';
            return 'info';
          },
          serializers: {
            req: (req: { id: unknown; method: unknown; url: unknown }) => ({
              id: req.id,
              method: req.method,
              url: requestPath(req.url),
            }),
            res: (res: { statusCode: unknown }) => ({
              statusCode: res.statusCode,
            }),
          },
          redact: { paths: REDACTED_PATHS, censor: '[REDACTED]' },
          // Проверки балансировщика каждые несколько секунд не засоряют лог
          autoLogging: {
            ignore: (req: IncomingMessage) => HEALTH_PATH.test(req.url ?? ''),
          },
          transport:
            config.env.NODE_ENV === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
        },
      }),
    }),
  ],
})
export class LoggingModule {}
