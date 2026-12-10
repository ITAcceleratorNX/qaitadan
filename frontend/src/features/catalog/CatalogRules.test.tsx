import { screen, within } from '@testing-library/react';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import { PackageModal } from './PackageModal';
import PackagesTab from './PackagesTab';

const QAITADAN = {
  id: '00000000-0000-4000-8000-0000000000d1',
  code: 'QAITADAN',
  name: 'Qaitadan',
  color: '#0D7A66',
  isActive: true,
  sortOrder: 1,
};
const BASE = {
  code: null,
  description: null,
  validFrom: null,
  validTo: null,
  responsibleEmployee: null,
  version: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};
const service = (id: string, name: string, extra: object = {}) => ({
  ...BASE,
  id,
  name,
  direction: null,
  isActive: true,
  specializationIds: [],
  type: 'MONTHLY',
  billingUnit: 'месяц',
  workScope: null,
  unitPrice: '100000.00',
  workUnit: null,
  baseVolume: null,
  ...extra,
});

function serveReferences() {
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([QAITADAN]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${API}/employees`, () => ok(page([]))),
  );
}

describe('состав пакета', () => {
  it('новую услугу выбирают из действующих и подходящих направлению пакета', async () => {
    serveReferences();
    server.use(
      http.get(`${API}/catalog/services`, () =>
        ok(
          page([
            service('common', 'Общая'),
            service('own', 'Своя', {
              direction: {
                id: QAITADAN.id,
                code: 'QAITADAN',
                name: 'Qaitadan',
              },
            }),
            service('other', 'Чужая', {
              direction: { id: 'adwave', code: 'ADWAVE', name: 'Adwave' },
            }),
            service('old', 'Архивная', { isActive: false }),
          ]),
        ),
      ),
    );
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <PackageModal item={null} onClose={vi.fn()} />
      </ReferencesProvider>,
      { session: sessionWith(['references.read', 'catalog.write']) },
    );

    await user.click(
      await screen.findByRole('button', { name: /^Направление/ }),
    );
    await user.click(screen.getByRole('option', { name: 'Qaitadan' }));
    await user.click(screen.getByRole('button', { name: /^Услуга/ }));
    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Выберите услугу', 'Общая', 'Своя']);
  });

  it('без услуг из каталога пакет не сохраняется', async () => {
    serveReferences();
    server.use(http.get(`${API}/catalog/services`, () => ok(page([]))));
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <PackageModal item={null} onClose={vi.fn()} />
      </ReferencesProvider>,
      { session: sessionWith(['references.read', 'catalog.write']) },
    );
    await user.type(await screen.findByLabelText(/^Название \*/), 'Пакет');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    // Ошибка у поля, а не только плейсхолдер списка
    expect(
      await screen.findByText('Выберите услугу', { selector: '.field-error' }),
    ).toBeVisible();
  });
});

describe('доска пакетов', () => {
  const pkg = {
    ...BASE,
    id: 'pkg-1',
    name: 'Старт',
    direction: null,
    isActive: true,
    price: null,
    isSelectable: false,
    itemsCount: 2,
    estimatedItemsTotal: '200000.00',
  };

  it('пакет с архивной услугой помечен, цена без значения — «Не задано»', async () => {
    serveReferences();
    server.use(http.get(`${API}/catalog/packages`, () => ok(page([pkg]))));
    renderWithProviders(
      <ReferencesProvider>
        <PackagesTab />
      </ReferencesProvider>,
      { session: sessionWith(['references.read', 'catalog.read']) },
    );
    expect(await screen.findByText('Недоступен для выбора')).toBeVisible();
    expect(screen.getByText('Не задано')).toBeVisible();
  });

  it('история цен показывает автора и выбирает версию на дату', async () => {
    serveReferences();
    const dates: (string | null)[] = [];
    const version = (
      id: string,
      amount: string | null,
      validFrom: string,
      validTo: string | null,
    ) => ({
      id,
      serviceId: null,
      packageId: pkg.id,
      amount,
      validFrom,
      validTo,
      createdById: 'u1',
      createdByName: 'Айгерим Сапарова',
      createdAt: '2026-01-01T10:00:00Z',
    });
    server.use(
      http.get(`${API}/catalog/packages`, () => ok(page([pkg]))),
      http.get(`${API}/catalog/packages/pkg-1/prices`, ({ request }) => {
        const date = new URL(request.url).searchParams.get('date');
        dates.push(date);
        return ok(
          page(
            date
              ? [version('v2', '0.00', '2026-01-01', null)]
              : [
                  version('v2', '0.00', '2026-01-01', null),
                  version('v1', null, '2025-01-01', '2025-12-31'),
                ],
          ),
        );
      }),
    );
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <PackagesTab />
      </ReferencesProvider>,
      { session: sessionWith(['references.read', 'catalog.read']) },
    );
    await user.click(await screen.findByRole('button', { name: 'Цены' }));
    const dialog = screen.getByRole('dialog', { name: 'Цены: «Старт»' });
    const history = await within(dialog).findByRole('list', {
      name: 'История цен',
    });
    expect(within(history).getAllByRole('listitem')).toHaveLength(2);
    expect(within(history).getAllByText(/Айгерим Сапарова/)).toHaveLength(2);
    // Ноль — явная цена, пустая — «Не задано»
    expect(within(history).getByText('Не задано')).toBeVisible();

    await user.click(
      within(dialog).getByRole('button', { name: 'Цена на дату' }),
    );
    await vi.waitFor(() => {
      expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    });
    expect(dates[0]).toBeNull();
    expect(dates.at(-1)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
