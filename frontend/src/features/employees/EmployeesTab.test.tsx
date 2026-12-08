import { screen } from '@testing-library/react';
import {
  page,
  renderWithProviders,
  sessionWithGrants,
} from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import EmployeesTab from './EmployeesTab';
import { PaymentTermForm } from './PaymentTermForm';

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

it('форма оплаты отправляет введённое основание и сумму', async () => {
  const onClose = vi.fn();
  const save = vi.fn<(body: unknown) => void>();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () =>
      ok({ paymentScheme: [{ code: 'FIXED', label: 'Фиксированный оклад' }] }),
    ),
    http.post(
      `${API}/employees/employee-id/payment-terms`,
      async ({ request }) => {
        save(await request.json());
        return ok({}, 201);
      },
    ),
  );
  const { user } = renderWithProviders(
    <ReferencesProvider>
      <PaymentTermForm employeeId="employee-id" term={null} onClose={onClose} />
    </ReferencesProvider>,
    { session: sessionWithGrants(read('ALL')) },
  );

  await user.type(await screen.findByLabelText(/Сумма в месяц/), '300000');
  await user.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByText('Укажите основание')).toBeVisible();
  expect(save).not.toHaveBeenCalled();

  await user.type(
    screen.getByLabelText(/Основание изменения/),
    'Согласован оклад',
  );
  await user.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByText('Новые условия сохранены')).toBeVisible();
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({
      scheme: 'FIXED',
      fixedAmount: '300000',
      reason: 'Согласован оклад',
    }),
  );
  expect(onClose).toHaveBeenCalledTimes(1);
});
