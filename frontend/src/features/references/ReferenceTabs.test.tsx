import { screen, within } from '@testing-library/react';
import type { GrantResponse } from '../../shared/api/schema';
import {
  page,
  renderWithProviders,
  sessionWithGrants,
} from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';
import DirectionsTab from './DirectionsTab';
import { ReferencesProvider } from './ReferencesContext';
import SpecializationsTab from './SpecializationsTab';
import WorkUnitsTab from './WorkUnitsTab';

type Permission = GrantResponse['permission'];

const grants = (...permissions: Permission[]) =>
  permissions.map((permission) => ({
    permission,
    scope: 'ALL' as const,
    directionIds: null,
  }));

const QAITADAN = {
  id: 'dir-q',
  code: 'QAITADAN',
  name: 'Qaitadan',
  color: '#0D7A66',
  isActive: true,
  sortOrder: 10,
};
const ARCHIVED = {
  ...QAITADAN,
  id: 'dir-old',
  code: 'OLD',
  name: 'Старое',
  isActive: false,
};

function renderTab(
  ui: React.ReactNode,
  permissions: Permission[],
  handlers: Parameters<typeof server.use> = [],
) {
  // Обработчики теста — первыми: MSW берёт первый подходящий
  server.use(
    ...handlers,
    http.get(`${API}/references/directions`, () =>
      ok(page([QAITADAN, ARCHIVED])),
    ),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
  return renderWithProviders(<ReferencesProvider>{ui}</ReferencesProvider>, {
    session: sessionWithGrants(grants('references.read', ...permissions)),
  });
}

const row = async (name: string) =>
  (await screen.findByText(name)).closest('tr') as HTMLElement;

describe('Единицы работ', () => {
  it('целая единица сохраняется с точностью 0, дробная — с выбранной', async () => {
    const created: unknown[] = [];
    server.use(
      http.post(`${API}/references/work-units`, async ({ request }) => {
        created.push(await request.json());
        return ok({}, 201);
      }),
    );
    const { user } = renderTab(<WorkUnitsTab />, ['references.write']);
    // Перехватываем список таблицы отдельно: каркас уже читает /work-units
    await user.click(
      await screen.findByRole('button', { name: 'Добавить единицу' }),
    );

    await user.type(screen.getByLabelText(/Код/), 'reels');
    await user.type(screen.getByLabelText(/Название/), 'Рилс');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(
      await screen.findByText(
        'Заглавные латинские буквы, цифры и _, первая — буква',
      ),
    ).toBeVisible();
    expect(created).toHaveLength(0);

    await user.clear(screen.getByLabelText(/Код/));
    await user.type(screen.getByLabelText(/Код/), 'REELS');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Единица работ добавлена')).toBeVisible();
    expect(created[0]).toEqual({
      code: 'REELS',
      name: 'Рилс',
      quantityPrecision: 0,
    });
  });

  it('дробная единица отправляет точность', async () => {
    const created: unknown[] = [];
    server.use(
      http.post(`${API}/references/work-units`, async ({ request }) => {
        created.push(await request.json());
        return ok({}, 201);
      }),
    );
    const { user } = renderTab(<WorkUnitsTab />, ['references.write']);
    await user.click(
      await screen.findByRole('button', { name: 'Добавить единицу' }),
    );
    await user.type(screen.getByLabelText(/Код/), 'HOUR');
    await user.type(screen.getByLabelText(/Название/), 'Час');
    await user.click(screen.getByRole('button', { name: /Тип количества/ }));
    await user.click(
      screen.getByRole('option', { name: 'Дробное количество' }),
    );
    await user.click(screen.getByRole('button', { name: /Точность/ }));
    await user.click(
      screen.getByRole('option', { name: '2 знака после запятой' }),
    );
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Единица работ добавлена')).toBeVisible();
    expect(created[0]).toMatchObject({ code: 'HOUR', quantityPrecision: 2 });
  });

  it('без права на запись — только просмотр', async () => {
    const list = [
      http.get(`${API}/references/work-units`, () =>
        ok(
          page([
            {
              id: 'u1',
              code: 'REELS',
              name: 'Рилс',
              isActive: true,
              sortOrder: 1,
              quantityPrecision: 0,
              quantityType: 'INTEGER',
            },
          ]),
        ),
      ),
    ];
    renderTab(<WorkUnitsTab />, [], list);
    expect(within(await row('Рилс')).getByText('Целое')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Добавить единицу' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Изменить' }),
    ).not.toBeInTheDocument();
  });
});

describe('Специализации', () => {
  const smm = {
    id: 's1',
    code: 'SMM',
    name: 'SMM',
    isActive: true,
    isSystem: true,
    directionIds: [QAITADAN.id],
  };

  it('у системной меняются только направления, в архив её не отправить', async () => {
    const patched: unknown[] = [];
    server.use(
      http.get(`${API}/specializations`, () => ok(page([smm]))),
      http.patch(`${API}/specializations/s1`, async ({ request }) => {
        patched.push(await request.json());
        return ok(smm);
      }),
    );
    const { user } = renderTab(<SpecializationsTab />, [
      'references.write',
      'employees.read',
    ]);
    const smmRow = await row('Системная');
    expect(
      within(smmRow).queryByRole('button', { name: 'В архив' }),
    ).not.toBeInTheDocument();

    await user.click(within(smmRow).getByRole('button', { name: 'Изменить' }));
    expect(screen.getByLabelText(/Название/)).toBeDisabled();
    // Архивное направление нельзя выбрать заново
    expect(screen.queryByLabelText('Старое (архив)')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Специализация сохранена')).toBeVisible();
    expect(patched[0]).toEqual({ directionIds: [QAITADAN.id] });
  });

  it('отказ архива показывает ошибку и не сообщает об успехе', async () => {
    const custom = {
      ...smm,
      id: 's2',
      code: 'MOTION',
      name: 'Моушн',
      isSystem: false,
    };
    server.use(
      http.get(`${API}/specializations`, () => ok(page([custom]))),
      http.post(`${API}/specializations/s2/archive`, () =>
        fail(
          409,
          'CONFLICT',
          'Специализация используется в активных назначениях',
        ),
      ),
    );
    const { user } = renderTab(<SpecializationsTab />, [
      'references.write',
      'employees.read',
    ]);
    await user.click(
      within(await row('Моушн')).getByRole('button', { name: 'Ещё действия' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'В архив' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'В архив',
      }),
    );
    expect(
      await screen.findByText(
        'Специализация используется в активных назначениях',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Перенесено в архив/)).not.toBeInTheDocument();
  });
});

describe('Направления', () => {
  it('новые не создаются, правка отправляет цвет заглавными', async () => {
    const patched: unknown[] = [];
    server.use(
      http.patch(`${API}/references/directions/dir-q`, async ({ request }) => {
        patched.push(await request.json());
        return ok(QAITADAN);
      }),
    );
    const { user } = renderTab(<DirectionsTab />, ['directions.manage']);
    const qRow = await row('QAITADAN');
    expect(
      screen.queryByRole('button', { name: /Добавить/ }),
    ).not.toBeInTheDocument();

    await user.click(
      within(qRow).getByRole('button', { name: 'Ещё действия' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Изменить' }));
    const name = screen.getByLabelText(/Название/);
    await user.clear(name);
    await user.type(name, 'Qaitadan Agency');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Направление сохранено')).toBeVisible();
    expect(patched[0]).toEqual({
      name: 'Qaitadan Agency',
      sortOrder: 10,
      color: '#0D7A66',
    });
  });

  it('без directions.manage — только просмотр', async () => {
    renderTab(<DirectionsTab />, []);
    await row('QAITADAN');
    expect(
      screen.queryByRole('button', { name: 'Изменить' }),
    ).not.toBeInTheDocument();
  });
});
