import { api } from './client';

export type CrmUser = {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  isActive: boolean;
  /** Действует одноразовый пароль: пользователь ещё не задал свой */
  mustChangePassword: boolean;
  lastLoginAt: string | null;
};

/** Роль из GET /meta/roles: список ролей и названия задаёт backend. */
export type RoleInfo = {
  code: string;
  nameRu: string;
  purpose: string;
  /** Роль с доступом к деньгам: выдаёт только CEO или операционный директор */
  privileged: boolean;
};

/** oneTimePassword показывается один раз; null — пароль не менялся */
export type UserWithPassword = {
  user: CrmUser;
  oneTimePassword: string | null;
};

export function listRoles() {
  return api<{ items: RoleInfo[] }>('/meta/roles');
}

export function listUsers() {
  return api<CrmUser[]>('/users');
}

export function createUser(body: {
  email: string;
  fullName: string;
  roles: string[];
}) {
  return api<UserWithPassword>('/users', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function setUserRoles(id: string, roles: string[]) {
  return api<UserWithPassword>(`/users/${id}/roles`, {
    method: 'PUT',
    body: JSON.stringify({ roles }),
  });
}

export function resetUserPassword(id: string) {
  return api<UserWithPassword>(`/users/${id}/reset-password`, {
    method: 'POST',
  });
}

export function setUserActive(id: string, isActive: boolean) {
  const action = isActive ? 'activate' : 'deactivate';
  return api<CrmUser>(`/users/${id}/${action}`, { method: 'POST' });
}
