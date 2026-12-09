import { NetworkError, errorFromResponse } from './errors';
import type { SessionResponse } from './schema';

const REFRESH_LOCK = 'qaitadan-session-refresh';
const REFRESH_PATH = '/api/v1/auth/refresh';
const ME_PATH = '/api/v1/auth/me';

/**
 * Access-токен живёт только в памяти вкладки. Refresh-токен — в httpOnly cookie:
 * скрипты на странице не могут прочитать его и украсть.
 */
let accessToken: string | null = null;
let refreshing: Promise<SessionResponse | null> | null = null;
let sessionLost: () => void = () => undefined;
let forbidden: () => void = () => undefined;
let refreshed: (session: SessionResponse) => void = () => undefined;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** Вызывается, когда сервер подтвердил, что сессия завершена. */
export function onSessionLost(listener: () => void) {
  sessionLost = listener;
}

/**
 * Вызывается, когда сервер ответил 403: права могли измениться, пока сессия действует.
 * Ответ на сам запрос прав (/auth/me) не сообщается, чтобы не зациклиться.
 */
export function onForbidden(listener: () => void) {
  forbidden = listener;
}

/**
 * Вызывается после каждого обновления сессии по cookie. В соседней вкладке мог войти
 * другой пользователь или измениться права: интерфейс сверяет их с прежними.
 */
export function onSessionRefreshed(
  listener: (session: SessionResponse) => void,
) {
  refreshed = listener;
}

/** Сбой сети браузер описывает по-английски («Failed to fetch»): заменяем понятным. */
export async function send(request: Request): Promise<Response> {
  try {
    return await fetch(request);
  } catch (error) {
    // Отмену запроса (TanStack Query, уход со страницы) показывать не нужно
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new NetworkError();
  }
}

async function requestRefresh(): Promise<SessionResponse | null> {
  const response = await send(
    new Request(new URL(REFRESH_PATH, location.origin), { method: 'POST' }),
  );
  if (response.status === 401) {
    accessToken = null;
    return null;
  }
  // Сбой сети или сервера — исключение, а не завершение сессии
  if (!response.ok) throw await errorFromResponse(response);
  const { data } = (await response.json()) as { data: SessionResponse };
  accessToken = data.accessToken;
  refreshed(data);
  return data;
}

/**
 * Обновляет сессию по cookie; null — сессии нет. Запросы одной вкладки ждут одно обновление,
 * вкладки обновляют сессию по очереди (Web Locks): у каждой будет свежая cookie.
 */
export function refreshSession(): Promise<SessionResponse | null> {
  refreshing ??= (
    'locks' in navigator
      ? navigator.locks.request(REFRESH_LOCK, requestRefresh)
      : requestRefresh()
  ).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function withToken(request: Request, token: string | null) {
  if (token) request.headers.set('Authorization', `Bearer ${token}`);
  return request;
}

/**
 * fetch клиента API: подставляет access-токен. Если он истёк, сессия обновляется
 * и запрос повторяется один раз.
 */
export async function authorizedFetch(request: Request): Promise<Response> {
  const isMe = new URL(request.url).pathname === ME_PATH;
  const response = await fetchWithSession(request);
  if (response.status === 403 && !isMe) forbidden();
  return response;
}

async function fetchWithSession(request: Request): Promise<Response> {
  const usedToken = accessToken;
  const retry = request.clone();
  const response = await send(withToken(request, usedToken));
  if (response.status !== 401 || !usedToken) return response;

  // Пока шёл запрос, токен мог обновить соседний запрос — тогда просто повторяем
  const refreshedMeanwhile = accessToken !== null && accessToken !== usedToken;
  if (refreshedMeanwhile || (await refreshSession())) {
    return send(withToken(retry, accessToken));
  }
  sessionLost();
  return response;
}
