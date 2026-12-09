import { screen } from '@testing-library/react';
import {
  page,
  renderWithProviders,
  sessionWithGrants,
} from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import EmployeesTab from './EmployeesTab';

const read = (scope: 'ALL' | 'TEAM') => [
  {
    permission: 'employees.read' as const,
    scope: 'ALL' as const,
    directionIds: null,
  },
  { permission: 'team.read' as const, scope, directionIds: null },
];

function renderEmployees(scope: 'ALL' | 'TEAM') {
  server.use(
    http.get(`${API}/employees`, () => ok(page([]))),
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
  return renderWithProviders(
    <ReferencesProvider>
      <EmployeesTab />
    </ReferencesProvider>,
    { session: sessionWithGrants(read(scope)) },
  );
}

describe('EmployeesTab', () => {
  it('«Моя команда» — у того, чьё право ограничено своей командой', async () => {
    renderEmployees('TEAM');
    expect(await screen.findByLabelText('Моя команда')).toBeVisible();
  });

  it('при праве на всех сотрудников отбора по команде нет', async () => {
    renderEmployees('ALL');
    expect(
      await screen.findByRole('heading', { name: 'Сотрудники не найдены' }),
    ).toBeVisible();
    expect(screen.queryByLabelText('Моя команда')).not.toBeInTheDocument();
  });
});
