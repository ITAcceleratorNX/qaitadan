import { screen, within } from '@testing-library/react';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import NormsTab from './NormsTab';

const REELS = {
  id: 'unit-reels',
  code: 'REELS',
  name: 'Рилс',
  isActive: true,
  sortOrder: 1,
  quantityPrecision: 0,
  quantityType: 'INTEGER',
};
const SMM = {
  id: 'spec-smm',
  code: 'SMM',
  name: 'SMM',
  isActive: true,
  isSystem: false,
  directionIds: [],
};
const NORM = {
  id: 'norm-1',
  specialization: { id: SMM.id, code: 'SMM', name: 'SMM' },
  projectRole: null,
  employee: null,
  direction: null,
  level: null,
  context: 'EMPLOYEE',
  metric: 'WORK_UNITS',
  workUnit: { id: REELS.id, code: 'REELS', name: 'Рилс' },
  periodCount: 1,
  periodUnit: 'MONTH',
  value: null,
  minValue: '20',
  maxValue: '30',
  comment: null,
  validFrom: '2026-01-01',
  validTo: null,
  isActive: true,
  version: 1,
  createdById: 'u1',
  createdByName: 'Айгерим Сапарова',
  createdAt: '2026-01-01T10:00:00Z',
};

function renderNorms(permissions: Parameters<typeof sessionWith>[0]) {
  const queries: URLSearchParams[] = [];
  const created: unknown[] = [];
  const versions: unknown[] = [];
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([REELS]))),
    http.get(`${API}/references/enums`, () =>
      ok({
        capacityMetric: [
          { code: 'WORK_UNITS', labelRu: 'Объём работ' },
          { code: 'MAX_ACTIVE_PROJECTS', labelRu: 'Проектов одновременно' },
          { code: 'UNITS_PER_MONTH', labelRu: 'Единиц работ в месяц' },
        ],
        capacityContext: [
          { code: 'EMPLOYEE', labelRu: 'На сотрудника' },
          { code: 'PROJECT', labelRu: 'На проект' },
        ],
        capacityPeriodUnit: [{ code: 'MONTH', labelRu: 'Месяц' }],
      }),
    ),
    http.get(`${API}/specializations`, () => ok(page([SMM]))),
    http.get(`${API}/capacity-norms`, ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return ok(page([NORM]));
    }),
    http.get(`${API}/capacity-norms/norm-1/history`, () => ok(page([NORM]))),
    http.post(`${API}/capacity-norms`, async ({ request }) => {
      created.push(await request.json());
      return ok(NORM, 201);
    }),
    http.post(`${API}/capacity-norms/norm-1/versions`, async ({ request }) => {
      versions.push(await request.json());
      return ok(NORM, 201);
    }),
  );
  const view = renderWithProviders(
    <ReferencesProvider>
      <NormsTab />
    </ReferencesProvider>,
    {
      session: sessionWith([
        'references.read',
        'workload.read',
        ...permissions,
      ]),
    },
  );
  return { ...view, queries, created, versions };
}

describe('Нормативы', () => {
  it('список — только общие нормативы, диапазон и период видны', async () => {
    const { queries } = renderNorms([]);
    const row = (await screen.findByText('Объём работ, Рилс')).closest(
      'tr',
    ) as HTMLElement;
    expect(within(row).getByText('20–30')).toBeVisible();
    expect(within(row).getByText('Месяц')).toBeVisible();
    expect(within(row).getByText('Общий')).toBeVisible();
    expect(queries[0]?.get('kind')).toBe('BASE');
    expect(
      screen.queryByRole('button', { name: 'Добавить норматив' }),
    ).not.toBeInTheDocument();
    expect(
      within(row).queryByRole('button', { name: 'Новая версия' }),
    ).not.toBeInTheDocument();
  });

  it('история показывает автора версии', async () => {
    const { user } = renderNorms([]);
    const row = (await screen.findByText('Объём работ, Рилс')).closest(
      'tr',
    ) as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'История' }));
    const history = await screen.findByRole('list', { name: 'История версий' });
    expect(within(history).getByText(/Айгерим Сапарова/)).toBeVisible();
  });

  it('объём на сотрудника требует целое число для целой единицы', async () => {
    const { user, created } = renderNorms([
      'references.write',
      'employees.read',
    ]);
    await user.click(
      await screen.findByRole('button', { name: 'Добавить норматив' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Новый норматив' });
    await user.click(
      within(dialog).getByRole('button', { name: /^Специализация/ }),
    );
    await user.click(screen.getByRole('option', { name: 'SMM' }));
    await user.click(
      within(dialog).getByRole('button', { name: /^Единица работ/ }),
    );
    await user.click(screen.getByRole('option', { name: 'Рилс' }));
    await user.type(within(dialog).getByLabelText(/^Ориентир/), '7,5');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      await within(dialog).findByText('«Рилс» — только целое количество'),
    ).toBeVisible();
    expect(created).toHaveLength(0);

    await user.clear(within(dialog).getByLabelText(/^Ориентир/));
    await user.type(within(dialog).getByLabelText(/^Ориентир/), '8');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Норматив сохранён')).toBeVisible();
    expect(created[0]).toMatchObject({
      specializationId: SMM.id,
      metric: 'WORK_UNITS',
      workUnitId: REELS.id,
      context: 'EMPLOYEE',
      periodCount: 1,
      periodUnit: 'MONTH',
      value: '8',
      minValue: null,
      maxValue: null,
      directionId: null,
    });
  });

  it('новая версия: диапазон «от» не больше «до», дата позже текущей', async () => {
    const { user, versions } = renderNorms(['references.write']);
    const row = (await screen.findByText('Объём работ, Рилс')).closest(
      'tr',
    ) as HTMLElement;
    // Третье действие строки — в меню «⋯»
    await user.click(within(row).getByRole('button', { name: 'Ещё действия' }));
    await user.click(screen.getByRole('menuitem', { name: 'Новая версия' }));
    const dialog = screen.getByRole('dialog', {
      name: 'Новая версия норматива',
    });
    const max = within(dialog).getByLabelText(/^До/);
    await user.clear(max);
    await user.type(max, '10');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      await within(dialog).findByText('«До» не меньше «от»'),
    ).toBeVisible();

    await user.clear(max);
    await user.type(max, '40');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      await screen.findByText('Новая версия норматива сохранена'),
    ).toBeVisible();
    expect(versions[0]).toMatchObject({
      value: null,
      minValue: '20',
      maxValue: '40',
    });
  });
});
