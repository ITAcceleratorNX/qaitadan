import { HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CONSTRAINT_ERRORS } from './constraint-errors';
import { DomainError } from './domain-error';
import { ERRORS, type ErrorCode } from './error-catalog';

/** Ответ об ошибке, который можно безопасно отдать клиенту. */
export interface ApiError {
  readonly status: number;
  readonly code: string;
  readonly message: string;
  readonly details?: unknown;
}

type ConstraintRegistry = Readonly<Record<string, ErrorCode>>;

/** SQLSTATE PostgreSQL → общий код, если ограничения нет в реестре. */
const SQLSTATE_ERRORS: Readonly<Record<string, ErrorCode>> = {
  '23505': 'UNIQUE_VIOLATION',
  '23503': 'REFERENCE_VIOLATION',
  '23514': 'CHECK_VIOLATION',
  '23P01': 'EXCLUSION_VIOLATION',
  P0001: 'BUSINESS_RULE_VIOLATION',
};

function fromCatalog(code: ErrorCode, details?: unknown): ApiError {
  const { status, message } = ERRORS[code];
  return details === undefined
    ? { status, code, message }
    : { status, code, message, details };
}

function fromHttpException(exception: HttpException): ApiError {
  const status = exception.getStatus();
  const code = HttpStatus[status] ?? 'HTTP_ERROR';
  const body = exception.getResponse();

  if (typeof body === 'string') {
    return { status, code, message: body };
  }
  const { message } = body as { message?: unknown };
  // ValidationPipe кладёт список нарушений в message
  if (Array.isArray(message)) {
    return fromCatalog('VALIDATION_FAILED', message);
  }
  return {
    status,
    code,
    message: typeof message === 'string' ? message : exception.message,
  };
}

/**
 * Prisma отдаёт нарушения CHECK, EXCLUDE и ошибки триггеров как PrismaClientUnknownRequestError;
 * SQLSTATE и имя ограничения есть только в тексте (проверено на Prisma 6.19, PR-0c).
 */
function parseDatabaseError(message: string): {
  sqlState?: string;
  constraint?: string;
} {
  const sqlState = /code: "([0-9A-Z]{5})"/.exec(message)?.[1];
  const constraint =
    /constraint \\?"([^"\\]+)\\?"/.exec(message)?.[1] ??
    /hint: Some\("([^"]+)"\)/.exec(message)?.[1];
  return { sqlState, constraint };
}

/** Ключ для CONSTRAINT_ERRORS: имя ограничения или «Модель(колонки)» для уникальности. */
function constraintKey({
  code,
  meta = {},
}: Prisma.PrismaClientKnownRequestError): string | undefined {
  if (typeof meta.constraint === 'string') return meta.constraint;
  if (code !== 'P2002' || !Array.isArray(meta.target)) return undefined;
  return `${String(meta.modelName)}(${meta.target.join(',')})`;
}

function fromPrismaKnown(
  error: Prisma.PrismaClientKnownRequestError,
  registry: ConstraintRegistry,
): ApiError {
  const meta = error.meta ?? {};
  const key = constraintKey(error);
  const mapped = key ? registry[key] : undefined;
  if (mapped) return fromCatalog(mapped);

  switch (error.code) {
    case 'P2002':
      return fromCatalog('UNIQUE_VIOLATION', { fields: meta.target });
    case 'P2003':
      return fromCatalog('REFERENCE_VIOLATION');
    case 'P2025':
      return fromCatalog('NOT_FOUND');
    case 'P2000':
      return fromCatalog('VALIDATION_FAILED');
    case 'P2010':
      // Ошибка raw SQL: вместо имени ограничения есть только SQLSTATE
      return fromCatalog(
        SQLSTATE_ERRORS[String(meta.code)] ?? 'INTERNAL_ERROR',
      );
    default:
      return fromCatalog('INTERNAL_ERROR');
  }
}

function fromPrismaUnknown(
  error: Prisma.PrismaClientUnknownRequestError,
  registry: ConstraintRegistry,
): ApiError {
  const { sqlState, constraint } = parseDatabaseError(error.message);
  const mapped =
    (constraint ? registry[constraint] : undefined) ??
    (sqlState ? SQLSTATE_ERRORS[sqlState] : undefined);
  return fromCatalog(mapped ?? 'INTERNAL_ERROR');
}

/** Ошибки body-parser (http-errors): например, слишком большое тело запроса. */
function isClientHttpError(
  value: unknown,
): value is { status: number; expose: true } {
  if (typeof value !== 'object' || value === null) return false;
  const { status, expose } = value as { status?: unknown; expose?: unknown };
  return (
    typeof status === 'number' &&
    status >= 400 &&
    status < 500 &&
    expose === true
  );
}

/**
 * Переводит любое исключение в безопасный ответ API. Тексты ошибок БД, SQL и стеки
 * клиенту не уходят никогда: в них имена таблиц, пути на сервере и данные строк (SEC-3).
 */
export function toApiError(
  exception: unknown,
  registry: ConstraintRegistry = CONSTRAINT_ERRORS,
): ApiError {
  if (exception instanceof DomainError) {
    return fromCatalog(exception.code, exception.details);
  }
  if (exception instanceof HttpException) {
    return fromHttpException(exception);
  }
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    return fromPrismaKnown(exception, registry);
  }
  if (exception instanceof Prisma.PrismaClientUnknownRequestError) {
    return fromPrismaUnknown(exception, registry);
  }
  if (isClientHttpError(exception)) {
    return fromCatalog(
      exception.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST',
    );
  }
  return fromCatalog('INTERNAL_ERROR');
}
