import { HttpResponse, http, type JsonBodyType } from 'msw';
import { setupServer } from 'msw/node';

/** Сервер API для тестов: каждый тест описывает нужные ему ответы через server.use(). */
export const server = setupServer();

export const API = `${location.origin}/api/v1`;

/** Успешный ответ в конверте backend. */
export const ok = (data: JsonBodyType, status = 200) =>
  HttpResponse.json({ success: true, data }, { status });

/** Ошибка в формате backend (§11.4). */
export const fail = (
  status: number,
  code: string,
  message: string,
  requestId = 'req-test-1',
) =>
  HttpResponse.json(
    { success: false, error: { code, message, details: null, requestId } },
    { status, headers: { 'X-Request-Id': requestId } },
  );

export { http, HttpResponse };
