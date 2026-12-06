/** Правила доступа раздела «Роли» (§6 плана ролей, решение ПМ №34). */
export const ROLE_ACCESS = {
  'GET /access-catalog': 'roles.read',
  'GET /roles': 'roles.read',
  'GET /roles/:id': 'roles.read',
  'POST /roles': 'roles.manage',
  'POST /roles/preview': 'roles.manage',
  'POST /roles/:id/preview': 'roles.manage',
  'PATCH /roles/:id': 'roles.manage',
  'POST /roles/:id/archive': 'roles.manage',
  'POST /roles/:id/restore': 'roles.manage',
} as const;
