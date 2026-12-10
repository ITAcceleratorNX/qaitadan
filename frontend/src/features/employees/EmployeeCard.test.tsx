import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { employeeFixture } from '../../test/employee';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';

const employee = employeeFixture({
  account: { id: 'u-1', fullName: 'Айгерим (учётная запись)' },
  specializations: [{ id: 's-1', name: 'SMM', level: 'MIDDLE' }],
});
const ENUMS = {
  capacityLevel: [
    { code: 'JUNIOR', labelRu: 'Junior' },
    { code: 'MIDDLE', labelRu: 'Middle' },
    { code: 'SENIOR', labelRu: 'Senior' },
  ],
  auditAction: [{ code: 'UPDATE', labelRu: 'Изменение' }],
};

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok(ENUMS)),
    http.get(`${API}/employees/${employee.id}`, () => ok(employee)),
    http.get(`${API}/users/assignees`, () => ok({ items: [] })),
  );
});

function openCard(permissions: Permission[]) {
  return renderWithProviders(<App />, {
    route: `/team/employees/${employee.id}`,
    session: sessionWith(['references.read', ...permissions]),
  });
}

describe('карточка сотрудника', () => {
  it('показывает профиль без оплаты, истории и действий, если прав нет', async () => {
    openCard(['employees.read']);
    expect(
      await screen.findByRole('heading', { name: 'Общие данные' }),
    ).toBeVisible();
    expect(screen.getByText('Айгерим (учётная запись)')).toBeVisible();
    const specializations = screen.getByRole('region', {
      name: 'Специализации',
    });
    expect(within(specializations).getByText('SMM')).toBeVisible();
    expect(await within(specializations).findByText('Middle')).toBeVisible();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'В архив' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Изменить связь' }),
    ).not.toBeInTheDocument();
  });

  it('вкладки «Оплата» и «История» — только по своим правам', async () => {
    server.use(
      http.get(`${API}/audit`, ({ request }) => {
        const query = new URL(request.url).searchParams;
        expect(query.get('entityType')).toBe('Employee');
        expect(query.get('entityId')).toBe(employee.id);
        return ok({
          items: [
            {
              id: 'e-1',
              occurredAt: '2026-12-01T10:00:00Z',
              requestId: null,
              ip: null,
              action: 'UPDATE',
              entityType: 'Employee',
              entityId: employee.id,
              changes: { phone: { from: 'x', to: 'y' } },
              reason: null,
              actor: { id: 'u-2', fullName: 'Опер. директор' },
            },
          ],
          meta: { limit: 50, nextAfter: null },
        });
      }),
    );
    const { user } = openCard([
      'employees.read',
      'compensation.read',
      'audit.read',
    ]);
    expect(await screen.findByRole('tab', { name: 'Оплата' })).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'История' }));
    const history = await screen.findByRole('list', {
      name: 'История профиля',
    });
    expect(within(history).getByText('Изменено: Телефон')).toBeVisible();
    expect(within(history).getByText(/Опер\. директор/)).toBeVisible();
    // Значения личных полей в истории не показываются
    expect(within(history).queryByText(/y/)).not.toBeInTheDocument();
  });

  it('архив предупреждает об отзыве доступа и показывает отказ backend', async () => {
    server.use(
      http.post(`${API}/employees/${employee.id}/archive`, () =>
        fail(
          409,
          'EMPLOYEE_HAS_ASSIGNMENTS',
          'У сотрудника есть активные назначения',
        ),
      ),
    );
    const { user } = openCard(['employees.read', 'employees.write']);
    await user.click(await screen.findByRole('button', { name: 'В архив' }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(/Доступ связанной учётной записи/),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'В архив' }));
    expect(
      await screen.findByText('У сотрудника есть активные назначения'),
    ).toBeVisible();
  });

  it('восстановление предупреждает, что роли не вернутся', async () => {
    server.use(
      http.get(`${API}/employees/${employee.id}`, () =>
        ok({ ...employee, isActive: false }),
      ),
    );
    const { user } = openCard(['employees.read', 'employees.write']);
    await user.click(
      await screen.findByRole('button', { name: 'Восстановить' }),
    );
    expect(
      within(screen.getByRole('dialog')).getByText(/Роли, доступ к CRM/),
    ).toBeVisible();
  });
});

it('список передаёт фильтры по специализации и уровню', async () => {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/specializations`, () =>
      ok(
        page([
          {
            id: 's-1',
            code: 'SMM',
            name: 'SMM',
            isActive: true,
            isSystem: false,
            directionIds: [],
            sortOrder: 1,
            version: 1,
          },
        ]),
      ),
    ),
    http.get(`${API}/employees`, ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return ok(page([employee]));
    }),
  );
  const { user } = renderWithProviders(<App />, {
    route: '/team/employees',
    session: sessionWith(['references.read', 'employees.read']),
  });
  expect(
    await screen.findByRole('link', { name: /Айгерим Тестова/ }),
  ).toHaveAttribute('href', `/team/employees/${employee.id}`);
  expect(await screen.findByText('SMM · Middle')).toBeVisible();

  await user.click(
    await screen.findByRole('button', { name: 'Специализация' }),
  );
  await user.click(screen.getByRole('option', { name: 'SMM' }));
  await user.click(screen.getByRole('button', { name: 'Уровень' }));
  await user.click(screen.getByRole('option', { name: 'Senior' }));
  await vi.waitFor(() => {
    const last = queries.at(-1);
    expect(last?.get('specializationId')).toBe('s-1');
    expect(last?.get('level')).toBe('SENIOR');
  });
});
