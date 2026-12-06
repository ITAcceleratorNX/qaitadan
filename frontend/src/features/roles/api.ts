import { api, unwrap } from '../../shared/api/client';
import type {
  CreateRoleDto,
  RoleChangesDto,
  RoleFieldsDto,
  UpdateRoleDto,
} from '../../shared/api/schema';
import { USERS_KEY } from '../users/api';

/** Ключ кэша ролей: изменение роли обновляет и форму пользователя. */
export const ROLES_KEY = ['roles'] as const;

const byId = (id: string) => ({ params: { path: { id } } });

/** Роли CRM с уровнями и режимами направлений: из них выбирают в форме пользователя. */
export const rolesQuery = {
  queryKey: [...ROLES_KEY, 'list'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    unwrap(api.GET('/api/v1/roles', { signal })),
} as const;

/** Роль целиком: права, направления и разрешения, которые она даёт. */
export const roleQuery = (id: string) =>
  ({
    queryKey: [...ROLES_KEY, 'one', id],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      unwrap(api.GET('/api/v1/roles/{id}', { ...byId(id), signal })),
  }) as const;

/** Каталог доступа меняется только с новой версией CRM. */
export const catalogQuery = {
  queryKey: ['access-catalog'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    unwrap(api.GET('/api/v1/access-catalog', { signal })),
  staleTime: Infinity,
} as const;

/** Кто держит роль, включая отключённых. Под ключом пользователей: выдача роли его обновит. */
export const holdersQuery = (roleId: string) =>
  ({
    queryKey: [...USERS_KEY, 'holders', roleId],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      unwrap(
        api.GET('/api/v1/users', { params: { query: { roleId } }, signal }),
      ),
  }) as const;

export const rolesApi = {
  create: (body: CreateRoleDto) => unwrap(api.POST('/api/v1/roles', { body })),
  previewNew: (body: RoleFieldsDto) =>
    unwrap(api.POST('/api/v1/roles/preview', { body })),
  preview: (id: string, body: RoleChangesDto) =>
    unwrap(api.POST('/api/v1/roles/{id}/preview', { ...byId(id), body })),
  update: (id: string, body: UpdateRoleDto) =>
    unwrap(api.PATCH('/api/v1/roles/{id}', { ...byId(id), body })),
  archive: (id: string, reason: string) =>
    unwrap(
      api.POST('/api/v1/roles/{id}/archive', { ...byId(id), body: { reason } }),
    ),
  restore: (id: string, reason: string) =>
    unwrap(
      api.POST('/api/v1/roles/{id}/restore', { ...byId(id), body: { reason } }),
    ),
};
