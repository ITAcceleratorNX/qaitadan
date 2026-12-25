import { screen, within } from '@testing-library/react';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { USUAL_RATE } from '../../test/paymentTerm';
import { ReferencesProvider } from '../references/ReferencesContext';
import RatesTab from './RatesTab';
import { checkTiers, emptyTier } from './tiers';

const SECOND = {
  id: 'unit-sec',
  code: 'SECOND',
  name: 'Секунда',
  isActive: true,
  sortOrder: 1,
  quantityPrecision: 0,
  quantityType: 'INTEGER',
};
const MOTION = {
  id: 'spec-motion',
  code: 'MOTION',
  name: 'Моушн',
  isActive: true,
  isSystem: false,
  directionIds: [],
};
const CARD = {
  ...USUAL_RATE,
  id: 'card-1',
  specialization: { id: MOTION.id, code: 'MOTION', name: 'Моушн' },
  projectRole: null,
  direction: null,
  scheme: 'FIXED_PLUS_PER_PROJECT',
  baseSalary: '300000.00',
  plannedProjectsPerPerson: '4',
  ratePerProject: '25000.00',
  workUnit: null,
  tiers: [],
  validFrom: '2026-01-01',
  validTo: null,
  reason: 'Утверждено',
  isActive: true,
  version: 1,
  createdById: 'u1',
  createdByName: 'Айгерим Сапарова',
  createdAt: '2026-01-01T10:00:00Z',
};

function renderRates(permissions: Parameters<typeof sessionWith>[0]) {
  const created: unknown[] = [];
  const archived: unknown[] = [];
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([SECOND]))),
    http.get(`${API}/references/enums`, () =>
      ok({
        paymentScheme: [
          { code: 'FIXED', labelRu: 'Оклад в месяц' },
          { code: 'PER_PROJECT', labelRu: 'За проект' },
          {
            code: 'FIXED_PLUS_PER_PROJECT',
            labelRu: 'Оклад и доплата за проект',
          },
          { code: 'PER_UNIT', labelRu: 'За единицу работы' },
          { code: 'MANUAL', labelRu: 'Считается вручную' },
        ],
      }),
    ),
    http.get(`${API}/specializations`, () => ok(page([MOTION]))),
    http.get(`${API}/role-rate-cards`, () => ok(page([CARD]))),
    http.get(`${API}/role-rate-cards/card-1/history`, () => ok(page([CARD]))),
    http.post(`${API}/role-rate-cards`, async ({ request }) => {
      created.push(await request.json());
      return ok(CARD, 201);
    }),
    http.post(`${API}/role-rate-cards/card-1/archive`, async ({ request }) => {
      archived.push(await request.json());
      return ok({ ...CARD, isActive: false });
    }),
  );
  const view = renderWithProviders(
    <ReferencesProvider>
      <RatesTab />
    </ReferencesProvider>,
    {
      session: sessionWith([
        'references.read',
        'base_rates.read',
        ...permissions,
      ]),
    },
  );
  return { ...view, created, archived };
}

const choose = async (
  user: ReturnType<typeof renderRates>['user'],
  scope: HTMLElement,
  field: RegExp,
  option: string,
) => {
  await user.click(within(scope).getByRole('button', { name: field }));
  await user.click(screen.getByRole('option', { name: option }));
};

describe('Базовые ставки', () => {
  it('без права записи — список и история, суммы по схеме', async () => {
    const { user } = renderRates([]);
    const row = (await screen.findByText('Оклад и доплата за проект')).closest(
      'tr',
    ) as HTMLElement;
    expect(within(row).getByText(/Проектов в плане: 4/)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Добавить ставку' }),
    ).not.toBeInTheDocument();
    expect(
      within(row).queryByRole('button', { name: 'В архив' }),
    ).not.toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'История' }));
    const history = await screen.findByRole('list', { name: 'История версий' });
    expect(within(history).getByText(/Основание: Утверждено/)).toBeVisible();
  });

  it('сдельная ставка: интервалы с явной включённостью границ', async () => {
    const { user, created } = renderRates([
      'base_rates.write',
      'employees.read',
    ]);
    await user.click(
      await screen.findByRole('button', { name: 'Добавить ставку' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Новая базовая ставка' });
    await choose(user, dialog, /^Специализация/, 'Моушн');
    await choose(user, dialog, /^Схема оплаты/, 'За единицу работы');
    expect(
      within(dialog).queryByLabelText(/Оклад в месяц/),
    ).not.toBeInTheDocument();
    await choose(user, dialog, /^Единица работы/, 'Секунда');
    await user.type(within(dialog).getByLabelText(/^До/), '45');
    await user.type(
      within(dialog).getByLabelText(/Ставка за единицу/),
      '15000',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Добавить интервал' }),
    );
    const rates = within(dialog).getAllByLabelText(/Ставка за единицу/);
    await user.type(rates[1] as HTMLElement, '20000');
    await user.type(
      within(dialog).getByLabelText(/Основание/),
      'Тарифы моушна',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    // Граница 45: первый интервал её не включает, второй включает — пересечения нет
    expect(await screen.findByText('Базовая ставка сохранена')).toBeVisible();
    expect(created[0]).toMatchObject({
      specializationId: MOTION.id,
      directionId: null,
      scheme: 'PER_UNIT',
      baseSalary: null,
      ratePerProject: null,
      plannedProjectsPerPerson: null,
      workUnitId: SECOND.id,
      reason: 'Тарифы моушна',
      tiers: [
        {
          fromVolume: '0',
          toVolume: '45',
          fromInclusive: true,
          toInclusive: false,
          rate: '15000',
        },
        {
          fromVolume: '45',
          toVolume: null,
          fromInclusive: true,
          toInclusive: false,
          rate: '20000',
        },
      ],
    });
  });

  it('архив — с основанием', async () => {
    const { user, archived } = renderRates(['base_rates.write']);
    const row = (await screen.findByText('Оклад и доплата за проект')).closest(
      'tr',
    ) as HTMLElement;
    // Третье действие строки — в меню «⋯»
    await user.click(within(row).getByRole('button', { name: 'Ещё действия' }));
    await user.click(screen.getByRole('menuitem', { name: 'В архив' }));
    const dialog = screen.getByRole('dialog', {
      name: 'Перенести ставку в архив?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'В архив' }));
    expect(await within(dialog).findByText('Заполните поле')).toBeVisible();
    await user.type(
      within(dialog).getByLabelText(/Основание/),
      'Схема больше не используется',
    );
    await user.click(within(dialog).getByRole('button', { name: 'В архив' }));
    expect(await screen.findByText('Ставка перенесена в архив')).toBeVisible();
    expect(archived[0]).toEqual({ reason: 'Схема больше не используется' });
  });
});

describe('проверка интервалов', () => {
  const run = (tiers: ReturnType<typeof emptyTier>[]) => {
    const issues: string[] = [];
    checkTiers(
      tiers,
      (path, message) => issues.push(`${path.join('.')}: ${message}`),
      {
        id: 'u',
        name: 'Секунда',
        quantityPrecision: 0,
      },
    );
    return issues;
  };
  const tier = (
    from: string,
    to: string,
    fromInc: boolean,
    toInc: boolean,
  ) => ({
    fromVolume: from,
    toVolume: to,
    fromInclusive: fromInc,
    toInclusive: toInc,
    rate: '100',
  });

  it('общая граница допустима, только если её включает один интервал', () => {
    expect(
      run([tier('0', '45', true, false), tier('45', '', true, false)]),
    ).toEqual([]);
    expect(
      run([tier('0', '45', true, true), tier('45', '', true, false)]),
    ).toEqual(['tiers.1.fromVolume: Интервал пересекается с предыдущим']);
  });

  it('бесконечный интервал не включает верхнюю границу, точность единицы соблюдается', () => {
    expect(run([tier('0', '', true, true)])).toEqual([
      'tiers.0.toInclusive: Без верхней границы её нельзя включить',
    ]);
    expect(run([tier('0', '4.5', true, false)])).toEqual([
      'tiers.0.toVolume: «Секунда» — только целые границы',
    ]);
    expect(run([tier('10', '5', true, false)])).toEqual([
      'tiers.0.toVolume: «До» больше «от»',
    ]);
  });
});
