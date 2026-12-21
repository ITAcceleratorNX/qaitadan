import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { GrantResponse, Permission } from '../../shared/api/schema';
import { ADWAVE, QAITADAN, REELS, normFixture } from '../../test/capacityNorm';
import { employeeFixture } from '../../test/employee';
import {
  page,
  renderWithProviders,
  sessionWith,
  sessionWithGrants,
} from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';

const employee = employeeFixture({
  specializations: [{ id: 's-1', name: 'SMM', level: 'MIDDLE' }],
  directions: [QAITADAN, ADWAVE],
});

const BASE = normFixture();
const PERSONAL = normFixture({
  id: 'norm-personal',
  employee: { id: employee.id, fullName: employee.fullName },
  direction: QAITADAN,
  value: '20',
});

const ENUMS = {
  capacityLevel: [{ code: 'MIDDLE', labelRu: 'Middle' }],
  capacityMetric: [
    { code: 'WORK_UNITS', labelRu: 'Объём работ' },
    { code: 'MAX_ACTIVE_PROJECTS', labelRu: 'Проектов одновременно' },
    { code: 'UNITS_PER_MONTH', labelRu: 'Единиц работ в месяц' },
  ],
  capacityContext: [{ code: 'EMPLOYEE', labelRu: 'На сотрудника' }],
  capacityPeriodUnit: [{ code: 'MONTH', labelRu: 'Месяц' }],
};

function setup() {
  const applicable: URLSearchParams[] = [];
  const created: unknown[] = [];
  server.use(
    http.get(`${API}/references/directions`, () =>
      ok(page([QAITADAN, ADWAVE].map((d) => ({ ...d, isActive: true })))),
    ),
    http.get(`${API}/references/work-units`, () =>
      ok(
        page([
          {
            ...REELS,
            isActive: true,
            sortOrder: 1,
            quantityPrecision: 0,
            quantityType: 'INTEGER',
          },
        ]),
      ),
    ),
    http.get(`${API}/references/enums`, () => ok(ENUMS)),
    http.get(`${API}/employees/${employee.id}`, () => ok(employee)),
    http.get(`${API}/users/assignees`, () => ok({ items: [] })),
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
          },
        ]),
      ),
    ),
    http.get(`${API}/capacity-norms`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      if (query.get('kind') === 'BASE') return ok(page([BASE]));
      return ok(page([PERSONAL]));
    }),
    http.get(`${API}/capacity-norms/applicable`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      applicable.push(query);
      // Личный — только для Qaitadan, в Adwave действует базовый
      return ok(query.get('directionId') === QAITADAN.id ? PERSONAL : BASE);
    }),
    http.post(`${API}/capacity-norms`, async ({ request }) => {
      created.push(await request.json());
      return ok(PERSONAL, 201);
    }),
  );
  return { applicable, created };
}

function openNorms(session: ReturnType<typeof sessionWith>) {
  return renderWithProviders(<App />, {
    route: `/team/employees/${employee.id}`,
    session,
  });
}

const READ: Permission[] = ['references.read', 'employees.read'];

describe('нормативы в карточке сотрудника', () => {
  it('показывают значение и источник, выбранные backend, на дату', async () => {
    const { applicable } = setup();
    const { user } = openNorms(sessionWith([...READ, 'workload.read']));
    await user.click(await screen.findByRole('tab', { name: 'Нормативы' }));
    const table = await screen.findByRole('region', {
      name: 'Применимые нормативы',
    });
    expect(
      await within(table).findByText('Индивидуальный по направлению'),
    ).toBeVisible();
    expect(within(table).getByText('Общий базовый')).toBeVisible();
    expect(within(table).getByText('20')).toBeVisible();
    expect(within(table).getByText('30')).toBeVisible();
    const query = applicable[0];
    expect(query?.get('employeeId')).toBe(employee.id);
    expect(query?.get('specializationId')).toBe('s-1');
    expect(query?.get('metric')).toBe('WORK_UNITS');
    expect(query?.get('workUnitId')).toBe(REELS.id);
    expect(query?.get('periodUnit')).toBe('MONTH');
    expect(query?.get('date')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Без права менять нормативы переопределения нет
    expect(
      within(table).queryByRole('button', { name: 'Переопределить' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Версии личных нормативов' }),
    ).toBeVisible();
  });

  it('без подходящего норматива — «Не задано», а не ноль', async () => {
    setup();
    server.use(http.get(`${API}/capacity-norms/applicable`, () => ok(null)));
    const { user } = openNorms(sessionWith([...READ, 'workload.read']));
    await user.click(await screen.findByRole('tab', { name: 'Нормативы' }));
    const table = await screen.findByRole('region', {
      name: 'Применимые нормативы',
    });
    expect(await within(table).findAllByText('Не задано')).toHaveLength(2);
    expect(within(table).queryByText('0')).not.toBeInTheDocument();
  });

  it('переопределение создаёт личный норматив и показывает конфликт дат', async () => {
    const { created } = setup();
    server.use(
      http.post(`${API}/capacity-norms`, async ({ request }) => {
        created.push(await request.json());
        return fail(
          409,
          'CAPACITY_NORM_EXISTS',
          'Такой норматив с этой даты уже есть. Укажите другую дату',
        );
      }),
    );
    const { user } = openNorms(
      sessionWith([...READ, 'workload.read', 'references.write']),
    );
    await user.click(await screen.findByRole('tab', { name: 'Нормативы' }));
    const table = await screen.findByRole('region', {
      name: 'Применимые нормативы',
    });
    const row = (await within(table).findByText('Общий базовый')).closest(
      'tr',
    ) as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Ещё действия' }));
    await user.click(screen.getByRole('menuitem', { name: 'Переопределить' }));
    const dialog = screen.getByRole('dialog', { name: 'Личный норматив' });
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      await within(dialog).findByText(/Такой норматив с этой даты уже есть/),
    ).toBeVisible();
    expect(created[0]).toMatchObject({
      employeeId: employee.id,
      specializationId: 's-1',
      directionId: ADWAVE.id,
      level: null,
      metric: 'WORK_UNITS',
      workUnitId: REELS.id,
      value: '30',
    });
    // Форма осталась открытой с введёнными значениями
    expect(
      within(dialog).getByRole('textbox', { name: /Ориентир/ }),
    ).toHaveValue('30');
  });

  it('вкладки нет без права на нормативы или вне своей команды', async () => {
    setup();
    openNorms(sessionWith(READ));
    expect(
      await screen.findByRole('heading', { name: 'Общие данные' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('tab', { name: 'Нормативы' }),
    ).not.toBeInTheDocument();
  });

  it('тимлид видит нормативы только своей команды', async () => {
    setup();
    const grants: GrantResponse[] = [
      ...READ.map((permission) => ({
        permission,
        scope: 'ALL' as const,
        directionIds: null,
      })),
      { permission: 'workload.read', scope: 'TEAM', directionIds: null },
    ];
    const session = sessionWithGrants(grants);
    server.use(
      http.get(`${API}/employees/${employee.id}`, () =>
        ok({
          ...employee,
          managerUser: { id: session.user.id, fullName: 'Тимлид' },
        }),
      ),
    );
    openNorms(session);
    expect(await screen.findByRole('tab', { name: 'Нормативы' })).toBeVisible();
  });
});
