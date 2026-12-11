import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { GrantResponse } from '../../shared/api/schema';
import { employeeFixture } from '../../test/employee';
import {
  page,
  renderWithProviders,
  sessionWithGrants,
} from '../../test/render';
import { API, http, ok, server } from '../../test/server';

const employee = employeeFixture();
const ENUMS = {
  accrualKind: [{ code: 'PER_UNIT', labelRu: 'Сдельно' }],
  accrualStatus: [{ code: 'APPROVED', labelRu: 'Подтверждено' }],
};

const grant = (
  permission: GrantResponse['permission'],
  scope: GrantResponse['scope'] = 'ALL',
): GrantResponse => ({ permission, scope, directionIds: null });

function open(grants: GrantResponse[], employeeId: string | null = null) {
  const requested: string[] = [];
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok(ENUMS)),
    http.get(`${API}/employees/${employee.id}`, () => ok(employee)),
    http.get(`${API}/employees/:id/accruals`, ({ request }) => {
      requested.push(new URL(request.url).pathname);
      return ok(
        page([
          {
            accrualMonth: '2026-11-01',
            projectId: 'prj-1',
            projectName: 'Проект Альфа',
            kind: 'PER_UNIT',
            status: 'APPROVED',
            count: 3,
            amountKzt: '49500.00',
          },
        ]),
      );
    }),
  );
  const session = sessionWithGrants([
    grant('references.read'),
    grant('employees.read'),
    ...grants,
  ]);
  session.user.employeeId = employeeId;
  renderWithProviders(<App />, {
    route: `/team/employees/${employee.id}?tab=accruals`,
    session,
  });
  return requested;
}

describe('вкладка «Начисления» сотрудника', () => {
  it('показывает начисления по месяцам, проектам и видам', async () => {
    const requested = open([grant('accrual.read')]);
    const table = await screen.findByRole('region', {
      name: 'Начисления сотрудника',
    });
    expect(within(table).getByText('Проект Альфа')).toBeVisible();
    expect(within(table).getByText('Сдельно')).toBeVisible();
    expect(within(table).getByText(/49\s500/)).toBeVisible();
    expect(within(table).getByText(/ноябрь 2026/i)).toBeVisible();
    expect(requested).toEqual([`/api/v1/employees/${employee.id}/accruals`]);
  });

  it('свои начисления видны только в своей карточке', async () => {
    const requested = open([grant('accrual.read', 'SELF')], 'other-employee');
    expect(
      await screen.findByRole('heading', { name: 'Общие данные' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('tab', { name: 'Начисления' }),
    ).not.toBeInTheDocument();
    expect(requested).toHaveLength(0);
  });

  it('в своей карточке вкладка есть и при области SELF', async () => {
    open([grant('accrual.read', 'SELF')], employee.id);
    expect(
      await screen.findByRole('tab', { name: 'Начисления' }),
    ).toBeVisible();
  });
});
