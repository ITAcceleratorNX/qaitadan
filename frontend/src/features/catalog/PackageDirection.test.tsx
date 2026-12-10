import { screen } from '@testing-library/react';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import { PackageModal } from './PackageModal';

it('после смены направления объясняет, какую услугу нужно заменить', async () => {
  const a = {
    id: 'd1',
    code: 'ADWAVE',
    name: 'Adwave',
    isActive: true,
    sortOrder: 1,
  };
  const b = {
    ...a,
    id: 'd2',
    code: 'QAITADAN',
    name: 'Qaitadan',
    sortOrder: 2,
  };
  server.use(
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () =>
      ok({ packageItemSource: [{ code: 'CATALOG', labelRu: 'Из каталога' }] }),
    ),
    http.get(`${API}/references/directions`, () => ok(page([a, b]))),
    http.get(`${API}/catalog/services`, () =>
      ok(
        page([
          {
            id: 's1',
            name: 'Услуга Adwave',
            direction: a,
            isActive: true,
            unitPrice: '100',
          },
          {
            id: 's2',
            name: 'Общая услуга',
            direction: null,
            isActive: true,
            unitPrice: '100',
          },
        ]),
      ),
    ),
    http.get(`${API}/employees`, () => ok(page([]))),
  );
  const { user } = renderWithProviders(
    <ReferencesProvider>
      <PackageModal item={null} onClose={vi.fn()} />
    </ReferencesProvider>,
    {
      session: sessionWith([
        'references.read',
        'catalog.write',
        'catalog.read',
      ]),
    },
  );
  await user.click(await screen.findByRole('button', { name: 'Направление' }));
  await user.click(await screen.findByRole('option', { name: 'Adwave' }));
  await user.click(screen.getByRole('button', { name: /^Услуга/ }));
  await user.click(
    await screen.findByRole('option', { name: 'Услуга Adwave' }),
  );
  await user.click(screen.getByRole('button', { name: 'Направление' }));
  await user.click(await screen.findByRole('option', { name: 'Qaitadan' }));
  expect(
    await screen.findByText(
      /Замените услуги другого направления: Услуга Adwave/,
    ),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: /^Услуга/ }));
  await user.click(await screen.findByRole('option', { name: 'Общая услуга' }));
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled();
});
