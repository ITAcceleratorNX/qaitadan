import { api } from './client';

export type CrmUser = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type CrmRole =
  | 'ADMIN'
  | 'OPERATIONS_DIRECTOR'
  | 'TEAM_LEAD'
  | 'SALES'
  | 'FINANCIER'
  | 'ACCOUNTANT';

export const CRM_ROLES: { value: CrmRole; label: string }[] = [
  { value: 'ADMIN', label: 'Администратор' },
  { value: 'OPERATIONS_DIRECTOR', label: 'Операционный директор' },
  { value: 'TEAM_LEAD', label: 'Тимлид' },
  { value: 'SALES', label: 'Продажник' },
  { value: 'FINANCIER', label: 'Финансист' },
  { value: 'ACCOUNTANT', label: 'Бухгалтер' },
];

export function listUsers() {
  return api<CrmUser[]>('/users');
}

export function createUser(body: {
  email: string;
  password: string;
  fullName: string;
  role: CrmRole;
  isActive?: boolean;
}) {
  return api<CrmUser>('/users', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateUserRole(id: string, role: CrmRole) {
  return api<CrmUser>(`/users/${id}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}
