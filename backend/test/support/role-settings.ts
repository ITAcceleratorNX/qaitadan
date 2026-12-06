import type { Scope } from '../../src/access/policy/permissions';
import type { TestApp } from './app';
import { TEST_PASSWORD, createUser } from './factories';
import {
  type ApiClient,
  type AuthSession,
  clientFor,
  dataOf,
  postLogin,
  sessionOf,
} from './http';

/** Основание для журнала: обязательно при каждом изменении роли. */
export const REASON = 'Согласовано с ПМ на встрече 05.12';

export interface RoleGrantBody {
  readonly resource: string;
  readonly level: string;
  readonly scope: Scope;
}

/** Роль так, как её отдаёт GET /roles/:id. */
export interface RoleView {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly directionMode: string;
  readonly level: string;
  readonly holders: number;
  readonly version: number;
  readonly directionIds: string[];
  readonly grants: RoleGrantBody[];
  readonly permissions: { permission: string; scope: string }[];
}

/** Чувствительный уровень: роль с ним — MANAGEMENT. */
export const CLIENTS_WRITE: RoleGrantBody = {
  resource: 'clients',
  level: 'WRITE',
  scope: 'ALL',
};
export const CLIENTS_READ: RoleGrantBody = { ...CLIENTS_WRITE, level: 'READ' };

let sequence = 0;

/** Роль для POST /roles/preview: уникальное название, во всех направлениях, без прав. */
export function draftBody(overrides: object = {}) {
  sequence += 1;
  return {
    name: `Тестовая роль ${sequence}`,
    description: 'Для e2e-теста',
    directionMode: 'ALL',
    grants: [],
    ...overrides,
  };
}

/** Тело POST /roles: то же с основанием. */
export function roleBody(overrides: object = {}) {
  return draftBody({ reason: REASON, ...overrides });
}

export async function createRole(
  api: ApiClient,
  overrides: object = {},
): Promise<RoleView> {
  return dataOf<RoleView>(
    await api.post('/roles', roleBody(overrides)).expect(201),
  );
}

export async function getRole(api: ApiClient, id: string): Promise<RoleView> {
  return dataOf<RoleView>(await api.get(`/roles/${id}`).expect(200));
}

/** Выдаёт роль напрямую в базе: настраиваемые роли через API выдаются по id с PR-R4. */
export async function grantDirectly(
  t: TestApp,
  userId: string,
  roleId: string,
): Promise<void> {
  await t.prisma.userRole.create({ data: { userId, roleId } });
}

/** Пользователь только с этой ролью, вошедший через настоящий POST /auth/login. */
export async function loginWithRole(
  t: TestApp,
  roleId: string,
): Promise<{ session: AuthSession; api: ApiClient }> {
  const user = await createUser(t.prisma, { roles: [] });
  await grantDirectly(t, user.id, roleId);
  const response = await postLogin(t.server, user.email, TEST_PASSWORD).expect(
    200,
  );
  const session = sessionOf(response, user);
  return { session, api: clientFor(t.server, session) };
}

export async function roleIdOf(t: TestApp, code: string): Promise<string> {
  return (await t.prisma.role.findUniqueOrThrow({ where: { code } })).id;
}
