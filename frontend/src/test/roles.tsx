import type { RoleResponse } from '../shared/api/schema';
import type { Permission } from '../features/auth/AuthContext';
import { ReferencesProvider } from '../features/references/ReferencesContext';
import RolesPage from '../features/roles/RolesPage';
import { CATALOG } from './access-catalog';
import { page, renderWithProviders, sessionWith } from './render';
import { API, http, ok, server } from './server';

/** Настраиваемая роль. Данные вымышленные. */
export const MANAGER: RoleResponse = {
  id: '00000000-0000-4000-8000-0000000000c1',
  name: 'Аккаунт-менеджер',
  description: 'Ведёт клиентов',
  isSystem: false,
  isActive: true,
  directionMode: 'ALL',
  level: 'STANDARD',
  holders: 0,
  version: 3,
  directionIds: [],
  grants: [{ resource: 'clients', level: 'READ', scope: 'ALL' }],
  permissions: [{ permission: 'client.read', scope: 'ALL' }],
};

/** Системная роль: прав в каталоге у неё нет, только разрешения. */
export const ADMIN: RoleResponse = {
  ...MANAGER,
  id: '00000000-0000-4000-8000-0000000000c0',
  name: 'Администратор',
  description: 'Учётные записи и справочники',
  isSystem: true,
  level: 'SERVER',
  holders: 1,
  version: 1,
  grants: [],
};

export const REASON = 'Решение ПМ от 04.12';

/** Ответ предпросмотра «ничего не меняется»: тест подменяет нужные части. */
export const NO_CHANGES = {
  level: { from: 'STANDARD', to: 'STANDARD' },
  holders: 0,
  grants: { added: [], changed: [], removed: [] },
  directionMode: { from: 'ALL', to: 'ALL' },
  directions: { added: [], removed: [] },
  problems: [],
} as const;

/** CEO: роли видит и меняет. */
export const CEO: Permission[] = ['roles.read', 'roles.manage'];

/**
 * Роли на «сервере»: обработчики изменений, которые добавляет тест, меняют их, как backend.
 * В sent тест складывает тела запросов.
 */
export function serveRoles(initial: RoleResponse[]) {
  const roles = new Map(initial.map((role) => [role.id, role]));
  const sent: Record<string, unknown> = {};
  server.use(
    // Список отдаёт роли целиком: лишние поля экран не читает
    http.get(`${API}/roles`, () => ok([...roles.values()])),
    http.get(`${API}/roles/:id`, ({ params }) =>
      ok(roles.get(String(params.id)) ?? null),
    ),
    http.get(`${API}/access-catalog`, () => ok(CATALOG)),
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
  return { roles, sent };
}

export function renderRolesPage(
  permissions: Permission[],
  route = '/settings/roles',
) {
  return renderWithProviders(
    <ReferencesProvider>
      <RolesPage />
    </ReferencesProvider>,
    { route, session: sessionWith(permissions) },
  );
}
