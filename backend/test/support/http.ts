import type { Role, User } from '@prisma/client';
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

export interface AuthSession {
  readonly user: User;
  readonly token: string;
  readonly auth: { Authorization: string };
}

/** Создаёт пользователя с ролями (можно без них) и входит через настоящий POST /auth/login. */
export async function loginAs(
  server: Server,
  prisma: PrismaService,
  ...roles: readonly Role[]
): Promise<AuthSession> {
  const user = await createUser(prisma, { roles });
  const response = await request(server)
    .post(`${API}/auth/login`)
    .send({ email: user.email, password: TEST_PASSWORD })
    .expect(200);
  const { accessToken } = dataOf<{ accessToken: string }>(response);
  return {
    user,
    token: accessToken,
    auth: { Authorization: `Bearer ${accessToken}` },
  };
}
