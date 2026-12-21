import { formatDate } from '../lib/format';
import type {
  ApiError400,
  ApiError401,
  ApiError403,
  ApiError404,
  ApiError409,
  ApiError422,
  ApiError429,
} from './schema';

/** Код из каталога ошибок backend (§11.3): список приходит из OpenAPI. */
export type ErrorCode =
  | (
      | ApiError400
      | ApiError401
      | ApiError403
      | ApiError404
      | ApiError409
      | ApiError422
      | ApiError429
    )['error']['code']
  | 'INTERNAL_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'PAYLOAD_TOO_LARGE';

/** Ошибка, которую вернул backend, или ответ не от backend (страница ошибки прокси). */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details?: unknown,
    /** По нему ошибку находят в журнале сервера (§13.3) */
    readonly requestId?: string,
  ) {
    super(message);
  }
}

/** Запрос не дошёл до сервера. */
export class NetworkError extends Error {
  override readonly name = 'NetworkError';

  constructor() {
    super('Нет связи с сервером. Проверьте интернет и повторите');
  }
}

type ErrorBody = {
  error?: {
    code?: unknown;
    message?: unknown;
    details?: unknown;
    requestId?: unknown;
  };
};

const text = (value: unknown) =>
  typeof value === 'string' ? value : undefined;

export async function errorFromResponse(response: Response): Promise<ApiError> {
  const headerId = response.headers.get('X-Request-Id') ?? undefined;
  const body = (await response.json().catch(() => null)) as ErrorBody | null;
  const code = text(body?.error?.code);
  const message = text(body?.error?.message);
  if (code && message) {
    return new ApiError(
      code,
      message,
      response.status,
      body?.error?.details,
      text(body?.error?.requestId) ?? headerId,
    );
  }
  // Ответил не backend: например, прокси, пока backend перезапускается
  return new ApiError(
    'SERVICE_UNAVAILABLE',
    'Сервер временно недоступен. Повторите позже',
    response.status,
    undefined,
    headerId,
  );
}

function withRetryAfter({ message, details }: ApiError) {
  const seconds = (details as { retryAfterSeconds?: unknown } | undefined)
    ?.retryAfterSeconds;
  if (typeof seconds !== 'number') return message;
  return `${message}. Повторить можно через ${Math.ceil(seconds / 60)} мин.`;
}

/** Нарушения проверки полей: сервер присылает их списком. */
function withDetails({ message, details }: ApiError) {
  if (!Array.isArray(details) || details.length === 0) return message;
  return `${message}: ${details.filter((item) => typeof item === 'string').join('; ')}`;
}

/** Доля роли занята: когда и сколько ещё свободно (дата «по» — включительно). */
function withFreeShare({ message, details }: ApiError) {
  const d = details as
    { from?: unknown; to?: unknown; available?: unknown } | undefined;
  if (typeof d?.from !== 'string' || typeof d.available !== 'string')
    return message;
  const when =
    typeof d.to === 'string'
      ? `с ${formatDate(d.from)} по ${formatDate(d.to)}`
      : `с ${formatDate(d.from)}`;
  return `Сумма долей по роли превысит 100 %: ${when} свободно ${d.available} %. Уменьшите долю или измените даты`;
}

/** Текст по коду, когда сообщения backend мало. Иначе показывается оно. */
const BY_CODE: Partial<Record<ErrorCode, (error: ApiError) => string>> = {
  TOO_MANY_ATTEMPTS: withRetryAfter,
  TOO_MANY_REQUESTS: withRetryAfter,
  VALIDATION_FAILED: withDetails,
  ASSIGNMENT_SHARE_EXCEEDED: withFreeShare,
  INTERNAL_ERROR: () =>
    'Ошибка на сервере. Если она повторится, сообщите команде',
};

/** Текст ошибки для пользователя. У ошибок сервера — код для поиска в журнале. */
export function errorMessage(error: unknown): string {
  if (error instanceof NetworkError) return error.message;
  if (!(error instanceof ApiError)) {
    return 'Что-то пошло не так. Обновите страницу и повторите';
  }
  const message = BY_CODE[error.code as ErrorCode]?.(error) ?? error.message;
  return error.status >= 500 && error.requestId
    ? `${message}. Код ошибки: ${error.requestId}`
    : message;
}

/**
 * 403 или 404: нет прав или запись вне области. Что именно — не раскрываем,
 * чтобы не подсказать, существует ли закрытая запись.
 */
export const isAccessDenied = (error: unknown) =>
  error instanceof ApiError && (error.status === 403 || error.status === 404);
