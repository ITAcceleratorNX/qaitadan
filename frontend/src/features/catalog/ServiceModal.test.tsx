import { screen } from '@testing-library/react';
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
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () =>
      ok({
        serviceType: [
          { code: 'MONTHLY', labelRu: 'Ежемесячная' },
          { code: 'ONE_TIME', labelRu: 'Разовая' },
        ],
      }),
    ),
    http.get(`${API}/employees`, () => ok(page([]))),
  );
}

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
    await user.type(screen.getByLabelText(/Базовая стоимость/), '1 500 000,10');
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
    await user.type(screen.getByLabelText(/Базовая стоимость/), '10.555');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(
      await screen.findByText('Сумма: число, до 2 знаков после точки'),
    ).toBeInTheDocument();
  });
});
