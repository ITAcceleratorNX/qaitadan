import { screen, within } from '@testing-library/react';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import { ServiceModal } from './ServiceModal';

const DIRECTION = {
  id: '00000000-0000-4000-8000-0000000000d1',
  code: 'ADWAVE',
  name: 'Adwave',
  isActive: true,
  sortOrder: 1,
};

function serveReferences() {
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([DIRECTION]))),
    http.get(`${API}/references/enums`, () =>
      ok({
        serviceType: [
          { code: 'MONTHLY', labelRu: 'Ежемесячная' },
          { code: 'ONE_TIME', labelRu: 'Разовая' },
        ],
      }),
    ),
    http.get(`${API}/employees`, () => ok(page([]))),
    http.get(`${API}/specializations`, () => ok(page(SPECIALIZATIONS))),
    http.get(`${API}/references/work-units`, () => ok(page([PIECE]))),
  );
}

const PIECE = {
  id: 'unit-piece',
  code: 'PIECE',
  name: 'Штука',
  isActive: true,
  sortOrder: 1,
  quantityPrecision: 0,
  quantityType: 'INTEGER',
};

const SPECIALIZATIONS = [
  {
    id: 's-common',
    code: 'PM',
    name: 'Проджект',
    isActive: true,
    isSystem: false,
    directionIds: [],
  },
  {
    id: 's-adwave',
    code: 'TARGET',
    name: 'Таргетолог',
    isActive: true,
    isSystem: false,
    directionIds: [DIRECTION.id],
  },
  {
    id: 's-other',
    code: 'SMM',
    name: 'SMM',
    isActive: true,
    isSystem: false,
    directionIds: ['other-direction'],
  },
  {
    id: 's-old',
    code: 'OLD',
    name: 'Старая',
    isActive: false,
    isSystem: false,
    directionIds: [],
  },
];

describe('ServiceModal', () => {
  it('отправляет цену строкой, без перевода в число', async () => {
    serveReferences();
    let body: Record<string, unknown> | undefined;
    server.use(
      http.post(`${API}/catalog/services`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return ok({ id: 'new-service' }, 201);
      }),
    );
    const onClose = vi.fn();
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <ServiceModal item={null} onClose={onClose} />
      </ReferencesProvider>,
      { session: sessionWith(['references.read', 'catalog.write']) },
    );

    await user.type(
      await screen.findByLabelText(/Название/),
      'Таргетированная реклама',
    );
    await user.type(screen.getByLabelText(/Клиентская цена/), '1 500 000,10');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await vi.waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(body).toMatchObject({
      name: 'Таргетированная реклама',
      unitPrice: '1500000.10',
      billingUnit: 'месяц',
      type: 'MONTHLY',
      directionId: DIRECTION.id,
    });
  });

  it('не отправляет цену с тремя знаками после запятой', async () => {
    serveReferences();
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <ServiceModal item={null} onClose={vi.fn()} />
      </ReferencesProvider>,
      { session: sessionWith(['references.read', 'catalog.write']) },
    );

    await user.type(await screen.findByLabelText(/Название/), 'Аудит');
    await user.type(screen.getByLabelText(/Клиентская цена/), '10.555');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(
      await screen.findByText('Сумма: число, до 2 знаков после точки'),
    ).toBeInTheDocument();
  });

  it('требуемые специализации — только действующие и подходящие направлению', async () => {
    serveReferences();
    let body: Record<string, unknown> | undefined;
    server.use(
      http.post(`${API}/catalog/services`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return ok({ id: 'new-service' }, 201);
      }),
    );
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <ServiceModal item={null} onClose={vi.fn()} />
      </ReferencesProvider>,
      {
        session: sessionWith([
          'references.read',
          'catalog.write',
          'employees.read',
        ]),
      },
    );

    const group = await screen.findByRole('group', {
      name: 'Требуемые специализации',
    });
    expect(
      within(group)
        .getAllByRole('checkbox')
        .map((box) => box.parentElement?.textContent),
    ).toEqual(['Проджект', 'Таргетолог']);
    await user.type(screen.getByLabelText(/Название/), 'Таргет');
    await user.click(within(group).getByLabelText('Проджект'));
    await user.click(within(group).getByLabelText('Таргетолог'));
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    await vi.waitFor(() => {
      expect(body).toMatchObject({
        specializationIds: ['s-common', 's-adwave'],
      });
    });
  });

  it('объём целой единицы не может быть дробным', async () => {
    serveReferences();
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <ServiceModal item={null} onClose={vi.fn()} />
      </ReferencesProvider>,
      { session: sessionWith(['references.read', 'catalog.write']) },
    );
    await user.type(await screen.findByLabelText(/Название/), 'Рилс');
    await user.click(screen.getByRole('button', { name: /Единица работ/ }));
    await user.click(screen.getByRole('option', { name: 'Штука' }));
    await user.type(screen.getByLabelText(/Плановый объём/), '2,5');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(
      await screen.findByText('«Штука» — только целое количество'),
    ).toBeVisible();
  });
});
