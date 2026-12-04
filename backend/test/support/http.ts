import type { User } from '@prisma/client';
import type { Role } from './roles';
import type { Server } from 'node:http';
import request, { type Response } from 'supertest';
import type { PrismaService } from '../../src/platform/database/prisma.service';
import { TEST_PASSWORD, createUser } from './factories';

export const API = '/api/v1';

/** data из конверта успешного ответа { success: true, data }. */
// Тело ответа supertest — any; T здесь — осознанное приведение к ожидаемой форме ответа
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export function dataOf<T>(response: Response): T {
  return (response.body as { data: T }).data;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

/** error из конверта ошибки { success: false, error }. */
export function errorOf(response: Response): ApiErrorBody {
  return (response.body as { error: ApiErrorBody }).error;
}

/** Значение APP_ORIGIN по умолчанию: с него браузер обновляет сессию. */
export const APP_ORIGIN = 'http://localhost:5173';

export interface AuthSession {
  readonly user: User;
  readonly token: string;
  readonly auth: { Authorization: string };
  /** Refresh-cookie «имя=значение». */
  readonly cookie: string;
}

/** Заголовок Set-Cookie с refresh-токеном целиком или undefined. */
export function setCookieOf(response: Response): string | undefined {
  const header = response.headers['set-cookie'] as unknown;
  const cookies = Array.isArray(header) ? (header as string[]) : [];
  return cookies.find((cookie) => cookie.startsWith('qaitadan_refresh='));
}

/** Refresh-cookie «имя=значение», которую браузер отправит обратно. */
export function cookieOf(response: Response): string {
  const cookie = setCookieOf(response)?.split(';')[0];
  if (!cookie) throw new Error('The response has no refresh cookie');
  return cookie;
}

/** Сессия из ответа на вход, обновление или смену пароля. */
export function sessionOf(response: Response, user: User): AuthSession {
  const { accessToken } = dataOf<{ accessToken: string }>(response);
  return {
    user,
    token: accessToken,
    auth: { Authorization: `Bearer ${accessToken}` },
    cookie: cookieOf(response),
  };
}

export function postLogin(server: Server, email: string, password: string) {
  return request(server).post(`${API}/auth/login`).send({ email, password });
}

export function postRefresh(server: Server, cookie: string) {
  return request(server)
    .post(`${API}/auth/refresh`)
    .set('Origin', APP_ORIGIN)
    .set('Cookie', cookie);
}

export function getMe(server: Server, session: Pick<AuthSession, 'auth'>) {
  return request(server).get(`${API}/auth/me`).set(session.auth);
}

/** Запросы от имени пользователя; путь — без /api/v1. */
export function clientFor(server: Server, { auth }: Pick<AuthSession, 'auth'>) {
  const agent = request(server);
  return {
    delete: (path: string, body: object) =>
      agent.delete(`${API}${path}`).set(auth).send(body),
    get: (path: string) => agent.get(`${API}${path}`).set(auth),
    post: (path: string, body: object = {}) =>
      agent.post(`${API}${path}`).set(auth).send(body),
    put: (path: string, body: object) =>
      agent.put(`${API}${path}`).set(auth).send(body),
    patch: (path: string, body: object) =>
      agent.patch(`${API}${path}`).set(auth).send(body),
  };
}

export type ApiClient = ReturnType<typeof clientFor>;

/** Создаёт пользователя с ролями (можно без них) и входит через настоящий POST /auth/login. */
export async function loginAs(
  server: Server,
  prisma: PrismaService,
  ...roles: readonly Role[]
): Promise<AuthSession> {
  const user = await createUser(prisma, { roles });
  const response = await postLogin(server, user.email, TEST_PASSWORD).expect(
    200,
  );
  return sessionOf(response, user);
}
