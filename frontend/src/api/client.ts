const API_BASE = '/api/v1';
const REFRESH_LOCK = 'qaitadan-session-refresh';

type ApiResponse<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: { code: string; message: string; details?: unknown };
    };

/** Ошибка, которую вернул backend: code — из каталога ошибок API. */
export class ApiRequestError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;

  constructor(message: string, code: string, status: number, details: unknown) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** Ответ на вход, обновление сессии и смену пароля. */
export type SessionResponse<TUser> = {
  accessToken: string;
  expiresInSeconds: number;
  user: TUser;
};

/**
 * Access-токен живёт только в памяти вкладки. Refresh-токен — в httpOnly cookie:
 * скрипты на странице не могут прочитать его и украсть.
 */
let accessToken: string | null = null;
let refreshing: Promise<SessionResponse<unknown> | null> | null = null;
let sessionLostListener: () => void = () => undefined;

/** Вызывается, когда сервер подтвердил, что сессия завершена. */
export function onSessionLost(listener: () => void) {
  sessionLostListener = listener;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** Сбой сети браузер описывает по-английски («Failed to fetch»): показываем понятный текст. */
async function request(path: string, options: RequestInit) {
  try {
    return await fetch(`${API_BASE}${path}`, options);
  } catch {
    throw new Error('Нет связи с сервером. Проверьте интернет и повторите');
  }
}

function send(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return request(path, { ...options, headers });
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;

  let json: ApiResponse<T>;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    // Ответил не backend, например страница ошибки reverse proxy
    throw new Error('Сервер временно недоступен. Повторите позже');
  }
  if (!json.success) {
    const { message, code, details } = json.error;
    throw new ApiRequestError(message, code, res.status, details);
  }
  return json.data;
}

async function requestRefresh(): Promise<SessionResponse<unknown> | null> {
  const res = await request('/auth/refresh', { method: 'POST' });
  if (res.status === 401) {
    accessToken = null;
    return null;
  }
  // Сбой сети или сервера — исключение, а не завершение сессии
  const session = await parse<SessionResponse<unknown>>(res);
  accessToken = session.accessToken;
  return session;
}

/**
 * Обновляет сессию по cookie; null — сессии нет. Запросы одной вкладки ждут одно обновление,
 * вкладки обновляют сессию по очереди (Web Locks): у каждой будет свежая cookie.
 */
export function refreshSession<
  TUser,
>(): Promise<SessionResponse<TUser> | null> {
  refreshing ??= (
    navigator.locks
      ? navigator.locks.request(REFRESH_LOCK, requestRefresh)
      : requestRefresh()
  ).finally(() => {
    refreshing = null;
  });
  return refreshing as Promise<SessionResponse<TUser> | null>;
}

/** Запрос к API. Если access-токен истёк, сессия обновляется и запрос повторяется один раз. */
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const usedToken = accessToken;
  const res = await send(path, options);
  if (res.status !== 401 || !usedToken) return parse<T>(res);

  // Пока шёл запрос, токен мог обновить соседний запрос — тогда просто повторяем
  const isAlreadyRefreshed = accessToken !== null && accessToken !== usedToken;
  if (isAlreadyRefreshed || (await refreshSession())) {
    return parse<T>(await send(path, options));
  }
  sessionLostListener();
  return parse<T>(res);
}

export function errorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback;
  if (error instanceof ApiRequestError && error.status === 429) {
    const { retryAfterSeconds } = (error.details ?? {}) as {
      retryAfterSeconds?: number;
    };
    if (retryAfterSeconds) {
      const minutes = Math.ceil(retryAfterSeconds / 60);
      return `${error.message}. Повторить можно через ${minutes} мин.`;
    }
  }
  return error.message;
}

export function formatMoney(value: string | number) {
  const num = typeof value === 'string' ? Number(value) : value;
  return new Intl.NumberFormat('ru-KZ', {
    style: 'currency',
    currency: 'KZT',
    maximumFractionDigits: 0,
  }).format(num);
}
