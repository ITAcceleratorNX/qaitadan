import { api, unwrap } from '../../shared/api/client';
import type { CreateUserDto, RoleAssignmentDto } from '../../shared/api/schema';

/**
 * Роль в форме пользователя. directionIds передаются только роли с режимом
 * ON_ASSIGNMENT, остальным направления задаёт сама роль (`toRoleAssignments()`).
 */
export type RoleAssignment = {
  roleId: string;
  directionIds: string[] | null;
};

/** Ключ кэша учётных записей; ответственные (assignees) тоже под ним. */
export const USERS_KEY = ['users'] as const;

/** Ключ кэша ролей: изменение роли в настройках обновляет и форму пользователя. */
export const ROLES_KEY = ['roles'] as const;

const byId = (id: string) => ({ params: { path: { id } } });

export const usersApi = {
  create: (body: CreateUserDto) => unwrap(api.POST('/api/v1/users', { body })),
  setRoles: (id: string, roles: RoleAssignmentDto[]) =>
    unwrap(
      api.PUT('/api/v1/users/{id}/roles', { ...byId(id), body: { roles } }),
    ),
  resetPassword: (id: string) =>
    unwrap(api.POST('/api/v1/users/{id}/reset-password', byId(id))),
  setActive: (id: string, isActive: boolean) =>
    unwrap(
      isActive
        ? api.POST('/api/v1/users/{id}/activate', byId(id))
        : api.POST('/api/v1/users/{id}/deactivate', byId(id)),
    ),
};

/** Учётных записей немного: backend отдаёт их одним списком. */
export const usersQuery = {
  queryKey: [...USERS_KEY, 'list'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    unwrap(api.GET('/api/v1/users', { signal })),
} as const;

/** Роли CRM с уровнями и режимами направлений: из них выбирают в форме пользователя. */
export const rolesQuery = {
  queryKey: [...ROLES_KEY, 'list'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    unwrap(api.GET('/api/v1/roles', { signal })),
} as const;
