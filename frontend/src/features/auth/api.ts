import { api, unwrap } from '../../shared/api/client';
import type { RoleInfoResponse } from '../../shared/api/schema';

export function login(email: string, password: string) {
  return unwrap(api.POST('/api/v1/auth/login', { body: { email, password } }));
}

export function changePassword(currentPassword: string, newPassword: string) {
  return unwrap(
    api.POST('/api/v1/auth/change-password', {
      body: { currentPassword, newPassword },
    }),
  );
}

export async function logout(scope: 'current' | 'all') {
  await (scope === 'all'
    ? api.POST('/api/v1/auth/logout-all')
    : api.POST('/api/v1/auth/logout'));
}

/** Роли CRM: названия и уровни задаёт backend. */
export const rolesQuery = {
  queryKey: ['meta', 'roles'],
  queryFn: async ({
    signal,
  }: {
    signal: AbortSignal;
  }): Promise<RoleInfoResponse[]> =>
    (await unwrap(api.GET('/api/v1/meta/roles', { signal }))).items,
  staleTime: Infinity,
} as const;
