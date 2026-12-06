import { screen, within } from '@testing-library/react';
import type {
  ManagedUserResponse,
  RoleSummaryResponse,
} from '../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import { CreateUserModal } from './CreateUserModal';
import { EditRolesModal } from './EditRolesModal';

const ADWAVE = {
  id: '00000000-0000-4000-8000-0000000000d2',
  code: 'ADWAVE',
  name: 'Adwave',
  color: '#1f6f8b',
  isActive: true,
  sortOrder: 2,
};

const role = (
  id: string,
  name: string,
  overrides: Partial<RoleSummaryResponse> = {},
): RoleSummaryResponse => ({
  id: `00000000-0000-4000-8000-0000000000${id}`,
  name,
  description: `Описание роли «${name}»`,
  isSystem: false,
  isActive: true,
  directionMode: 'ALL',
  level: 'STANDARD',
  holders: 0,
  version: 1,
  ...overrides,
});

const PERFORMER = role('b1', 'Исполнитель', { directionMode: 'ON_ASSIGNMENT' });
const ANALYST = role('b2', 'Аналитик', { directionMode: 'FIXED' });
const FINANCIER = role('b3', 'Финансист', { level: 'MANAGEMENT' });
const ADMIN = role('b4', 'Администратор', { isSystem: true, level: 'SERVER' });
const SALES = role('b5', 'МОП', { isActive: false });

const ROLES = [PERFORMER, ANALYST, FINANCIER, ADMIN, SALES];

/** Администратор: управляет обычными учётными записями. */
const ADMIN_SESSION = sessionWith([
  'users.manage',
  'users.manage.standard',
  'roles.read',
  'references.read',
]);

let body: { roles?: unknown } | undefined;

beforeEach(() => {
  body = undefined;
  server.use(
    http.get(`${API}/roles`, () => ok(ROLES)),
    http.get(`${API}/references/directions`, () => ok(page([ADWAVE]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
});

const option = (name: string) =>
  screen.queryByRole('checkbox', { name: new RegExp(`^${name}`) });

describe('Выбор ролей', () => {
  it('новый пользователь: роли из GET /roles, направления — только у роли по назначению', async () => {
    server.use(
      http.post(`${API}/users`, async ({ request }) => {
        body = (await request.json()) as typeof body;
        return ok({ user: {}, oneTimePassword: 'Test-Only-Password' }, 201);
      }),
    );
    const onCreated = vi.fn();
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <CreateUserModal onClose={vi.fn()} onCreated={onCreated} />
      </ReferencesProvider>,
      { session: ADMIN_SESSION },
    );

    await user.click(
      await screen.findByRole('checkbox', { name: /^Исполнитель/ }),
    );
    await user.type(screen.getByLabelText(/ФИО/), 'Новый Сотрудник');
    await user.type(screen.getByLabelText(/Email/), 'new@qaitadan.local');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Укажите хотя бы одно направление для роли «Исполнитель»',
    );
    expect(option('Аналитик')).toBeEnabled();
    expect(option('Финансист')).toBeDisabled();
    expect(option('Администратор')).toBeNull();
    expect(option('МОП')).toBeNull();

    const directions = screen.getByRole('group', {
      name: 'Направления роли «Исполнитель»',
    });
    await user.click(
      within(directions).getByRole('checkbox', { name: 'Adwave' }),
    );
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await vi.waitFor(() => {
      expect(onCreated).toHaveBeenCalled();
    });
    expect(body?.roles).toEqual([
      { roleId: PERFORMER.id, directionIds: [ADWAVE.id] },
    ]);
  });

  it('изменение ролей: направления роли FIXED не отправляются, архивную роль можно оставить', async () => {
    server.use(
      http.put(`${API}/users/:id/roles`, async ({ request }) => {
        body = (await request.json()) as typeof body;
        return ok({ user: {}, oneTimePassword: null });
      }),
    );
    const target: ManagedUserResponse = {
      id: '00000000-0000-4000-8000-0000000000a1',
      email: 'analyst@qaitadan.local',
      fullName: 'Аналитик Тестовый',
      roles: [
        { roleId: ANALYST.id, name: ANALYST.name, directionIds: [ADWAVE.id] },
        { roleId: SALES.id, name: SALES.name, directionIds: null },
      ],
      isActive: true,
      mustChangePassword: false,
      lastLoginAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      level: 'STANDARD',
    };
    const onSaved = vi.fn();
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <EditRolesModal user={target} onClose={vi.fn()} onSaved={onSaved} />
      </ReferencesProvider>,
      { session: ADMIN_SESSION },
    );

    const archived = await screen.findByRole('checkbox', { name: /^МОП/ });
    expect(archived).toBeChecked();
    expect(
      screen.getByText('В архиве: снять можно, выдать заново нельзя'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: 'Направления роли «Аналитик»' }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await vi.waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(body?.roles).toEqual([
      { roleId: ANALYST.id, directionIds: null },
      { roleId: SALES.id, directionIds: null },
    ]);
  });
});
