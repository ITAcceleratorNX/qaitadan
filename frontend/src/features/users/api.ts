import { api, unwrap } from '../../shared/api/client';
import type {
  CreateUserDto,
  RoleAssignmentResponse,
} from '../../shared/api/schema';

export type RoleAssignment = RoleAssignmentResponse;

/** Ключ кэша учётных записей; ответственные (assignees) тоже под ним. */
export const USERS_KEY = ['users'] as const;

const byId = (id: string) => ({ params: { path: { id } } });

export const usersApi = {
  create: (body: CreateUserDto) => unwrap(api.POST('/api/v1/users', { body })),
  setRoles: (id: string, roles: RoleAssignment[]) =>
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
