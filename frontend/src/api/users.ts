import { api } from './client';

/** Самый строгий уровень ролей учётной записи: от него зависит, кто ею управляет. */
export type AccountLevel = 'STANDARD' | 'MANAGEMENT' | 'SERVER';

/** Выданная роль; directionIds: null — роль действует во всех направлениях. */
export type RoleAssignment = {
  role: string;
  directionIds: string[] | null;
};

export type CrmUser = {
  id: string;
  email: string;
  fullName: string;
  roles: RoleAssignment[];
  level: AccountLevel;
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
  /** Кто выдаёт роль; CLOSED — никто, пока не согласован её доступ */
  level: AccountLevel | 'CLOSED';
  /** При выдаче роли нужно указать направления */
  needsDirections: boolean;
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
  roles: RoleAssignment[];
}) {
  return api<UserWithPassword>('/users', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function setUserRoles(id: string, roles: RoleAssignment[]) {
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
