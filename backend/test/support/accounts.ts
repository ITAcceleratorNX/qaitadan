import type { User } from '@prisma/client';
import type { Role } from './roles';
import request from 'supertest';
import { assign } from './access';
import type { TestApp } from './app';
import { API, type AuthSession, dataOf, postLogin, sessionOf } from './http';

/** Пароли, которые проходят правила надёжности. */
export const STRONG = 'зелёный слон пьёт чай';
export const ANOTHER_STRONG = 'ракета мебель облако';

/** Ответ на создание, сброс пароля и смену ролей. */
export interface UserWithPassword {
  user: { id: string; email: string; mustChangePassword: boolean };
  oneTimePassword: string | null;
}

export function postAs(
  t: TestApp,
  path: string,
  { auth }: AuthSession,
  body?: object,
) {
  return request(t.server).post(`${API}${path}`).set(auth).send(body);
}

/** Роли для запроса по id: тем, кому нужны направления, — все или только указанные. */
export function rolesBody(
  t: TestApp,
  roles: readonly Role[],
  directionIds: readonly string[] = Object.values(t.directions),
) {
  return assign(roles, directionIds).map(({ role, directionIds: ids }) => ({
    roleId: t.roles[role],
    directionIds: ids,
  }));
}

export function putRoles(
  t: TestApp,
  id: string,
  roles: Role[],
  { auth }: AuthSession,
) {
  return request(t.server)
    .put(`${API}/users/${id}/roles`)
    .set(auth)
    .send({ roles: rolesBody(t, roles) });
}

export function changePassword(
  t: TestApp,
  session: AuthSession,
  currentPassword: string,
  newPassword: string,
) {
  return postAs(t, '/auth/change-password', session, {
    currentPassword,
    newPassword,
  });
}

export async function loginWith(
  t: TestApp,
  user: User,
  password: string,
): Promise<AuthSession> {
  const response = await postLogin(t.server, user.email, password).expect(200);
  return sessionOf(response, user);
}

let sequence = 0;

/** Создаёт пользователя через API; возвращает одноразовый пароль, который видит создатель. */
export async function createThroughApi(
  t: TestApp,
  creator: AuthSession,
  roles: Role[],
): Promise<{ user: User; password: string }> {
  sequence += 1;
  const response = await postAs(t, '/users', creator, {
    email: `created${sequence}@test.local`,
    fullName: 'Новый сотрудник',
    roles: rolesBody(t, roles),
  }).expect(201);
  const { user, oneTimePassword } = dataOf<UserWithPassword>(response);
  return {
    user: await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    password: oneTimePassword ?? '',
  };
}
