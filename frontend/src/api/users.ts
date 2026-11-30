import { api } from './client';

export type CrmUser = {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
};

/** Роль из GET /meta/roles: список ролей и названия задаёт backend. */
export type RoleInfo = {
  code: string;
  nameRu: string;
  purpose: string;
  /** Роль с доступом к деньгам: выдаёт только CEO или операционный директор */
  privileged: boolean;
};

export function listRoles() {
  return api<{ items: RoleInfo[] }>('/meta/roles');
}

export function listUsers() {
  return api<CrmUser[]>('/users');
}

export function createUser(body: {
  email: string;
  password: string;
  fullName: string;
  roles: string[];
  isActive?: boolean;
}) {
  return api<CrmUser>('/users', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function setUserRoles(id: string, roles: string[]) {
  return api<CrmUser>(`/users/${id}/roles`, {
    method: 'PUT',
    body: JSON.stringify({ roles }),
  });
}
