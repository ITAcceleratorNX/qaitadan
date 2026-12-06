import { api, unwrap } from '../../shared/api/client';

export function login(email: string, password: string) {
  return unwrap(api.POST('/api/v1/auth/login', { body: { email, password } }));
}

/** Текущие роли и права: backend считает их по базе на каждый запрос. */
export function me() {
  return unwrap(api.GET('/api/v1/auth/me'));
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
