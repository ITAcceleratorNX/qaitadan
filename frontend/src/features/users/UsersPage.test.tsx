import { screen, within } from '@testing-library/react';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import UsersPage from './UsersPage';

const ADWAVE = {
  id: '00000000-0000-4000-8000-0000000000d2',
  code: 'ADWAVE',
  name: 'Adwave',
  color: '#1f6f8b',
  isActive: true,
  sortOrder: 2,
};

const LEAD = {
  id: '00000000-0000-4000-8000-0000000000a1',
  email: 'lead@qaitadan.local',
  fullName: 'Тимлид Тестовый',
  roles: [
    {
      roleId: '00000000-0000-4000-8000-0000000000b2',
      name: 'Тимлид',
      directionIds: [ADWAVE.id],
    },
  ],
  isActive: true,
  mustChangePassword: false,
  lastLoginAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  level: 'STANDARD',
};

describe('UsersPage', () => {
  it('показывает направления роли цветными метками', async () => {
    server.use(
      http.get(`${API}/users`, () => ok([LEAD])),
      http.get(`${API}/references/directions`, () => ok(page([ADWAVE]))),
      http.get(`${API}/references/work-units`, () => ok(page([]))),
      http.get(`${API}/references/enums`, () => ok({})),
    );
    renderWithProviders(
      <ReferencesProvider>
        <UsersPage />
      </ReferencesProvider>,
      { session: sessionWith(['users.manage', 'references.read']) },
    );

    const table = within(
      await screen.findByRole('region', { name: 'Пользователи' }),
    );
    const row = within(table.getByRole('row', { name: /Тимлид Тестовый/ }));
    expect(row.getByText('Adwave').style.getPropertyValue('--tag-color')).toBe(
      '#1f6f8b',
    );
  });
});
