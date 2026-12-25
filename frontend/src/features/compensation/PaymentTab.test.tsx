import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type {
  Permission,
  SalaryDirectionsResponse,
} from '../../shared/api/schema';
import { ADWAVE, normFixture, QAITADAN } from '../../test/capacityNorm';
import { employeeFixture } from '../../test/employee';
import { termFixture, USUAL_RATE } from '../../test/paymentTerm';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';

const employee = employeeFixture({
  specializations: [{ id: 's-1', name: 'Моушн', level: null }],
  directions: [QAITADAN, ADWAVE],
});
/** Второе направление с обычной оплатой: сейчас такое одно, но справочник открыт */
const SECOND = { ...QAITADAN, id: 'd-3', code: 'SECOND', name: 'Второе' };
const SHARED = { ...employee, directions: [QAITADAN, SECOND] };
const SALARY = termFixture({ plannedProjectsPerPerson: 4 });
const PER_PROJECT = termFixture({
  ...USUAL_RATE,
  id: 'term-2',
  scheme: 'PER_PROJECT',
  fixedAmount: null,
  perProjectAmount: '0.00',
  specialization: { id: 's-1', name: 'Моушн' },
  direction: { id: ADWAVE.id, code: ADWAVE.code, name: ADWAVE.name },
  reason: 'Ставка Adwave',
});
const CARD = {
  ...USUAL_RATE,
  id: 'card-1',
  specialization: { id: 's-1', code: 'MOTION', name: 'Моушн' },
  projectRole: null,
  direction: null,
  scheme: 'FIXED_PLUS_PER_PROJECT',
  baseSalary: '300000.00',
  plannedProjectsPerPerson: '5',
  ratePerProject: '25000.00',
  workUnit: null,
  tiers: [],
  validFrom: '2026-01-01',
  validTo: null,
  reason: 'Утверждено',
  isActive: true,
  version: 1,
  createdById: null,
  createdByName: null,
  createdAt: '2026-01-01T10:00:00Z',
};

/** Ставки ролей: у сотрудника специализация «Моушн» (s-1) */
const roleCard = (
  id: string,
  name: string,
  specializationId: string | null,
) => ({
  ...CARD,
  id,
  specialization: null,
  projectRole: {
    id: `r-${id}`,
    code: id.toUpperCase(),
    name,
    specializationId,
  },
});
const OTHER_ROLE = roleCard('designer', 'Дизайнер', 's-2');
const OWN_ROLE = roleCard('motion', 'Моушн-дизайнер', 's-1');
const LEAD_ROLE = roleCard('lead', 'Тимлид', null);

const salaryDirections = (
  fields: Partial<SalaryDirectionsResponse> = {},
): SalaryDirectionsResponse => ({
  employeeId: employee.id,
  month: '2026-12-01',
  directions: [
    { id: QAITADAN.id, name: QAITADAN.name },
    { id: SECOND.id, name: SECOND.name },
  ],
  isRequired: true,
  currentDirectionId: null,
  versions: [],
  ...fields,
});

const PROJECTS_NORM = normFixture({
  metric: 'MAX_ACTIVE_PROJECTS',
  workUnit: null,
  value: null,
  minValue: '2',
  maxValue: '3',
});

function setup(
  permissions: Permission[],
  who = employee,
  terms = [SALARY, PER_PROJECT],
  query = '',
  salary: Partial<SalaryDirectionsResponse> = {},
) {
  const chosen: unknown[] = [];
  const lists: URLSearchParams[] = [];
  const created: unknown[] = [];
  const versions: unknown[] = [];
  server.use(
    http.get(`${API}/references/directions`, () =>
      ok(
        page(
          [QAITADAN, ADWAVE, SECOND].map((d) => ({
            ...d,
            isActive: true,
            adwavePay: d === ADWAVE,
          })),
        ),
      ),
    ),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () =>
      ok({
        paymentScheme: [
          { code: 'FIXED', labelRu: 'Оклад' },
          { code: 'PER_PROJECT', labelRu: 'За проект' },
          { code: 'FIXED_PLUS_PER_PROJECT', labelRu: 'Оклад + за проект' },
          { code: 'PER_UNIT', labelRu: 'Сдельная' },
          { code: 'MANUAL', labelRu: 'Ручная' },
          { code: 'COMMISSION', labelRu: 'Комиссия с продаж' },
        ],
        paymentRateBasis: [
          { code: 'CONTRACT_PERIOD', labelRu: 'За договорный период' },
          { code: 'MONTH', labelRu: 'За месяц' },
        ],
        payPercentSource: [
          { code: 'NOT_APPLIED', labelRu: 'Без процента, полная ставка' },
          { code: 'PLAN_COMPLETION', labelRu: 'Выполнение личного плана' },
        ],
        overLimitRule: [
          { code: 'CAP_AT_100', labelRu: 'Не больше полной ставки' },
          { code: 'ACTUAL', labelRu: 'По фактическому проценту' },
        ],
        commissionBase: [
          {
            code: 'CONFIRMED_AMOUNT',
            labelRu: 'Сумма, подтверждённая финансистом',
          },
        ],
        commissionEvent: [
          { code: 'PROJECT_LAUNCHED', labelRu: 'Проект запущен' },
        ],
        capacityMetric: [
          { code: 'MAX_ACTIVE_PROJECTS', labelRu: 'Проектов одновременно' },
        ],
      }),
    ),
    http.get(`${API}/capacity-norms`, ({ request }) =>
      ok(
        page(
          new URL(request.url).searchParams.get('kind') === 'BASE'
            ? [PROJECTS_NORM]
            : [],
        ),
      ),
    ),
    http.get(`${API}/employees/${employee.id}/salary-directions`, () =>
      ok(salaryDirections(salary)),
    ),
    http.post(
      `${API}/employees/${employee.id}/salary-directions`,
      async ({ request }) => {
        chosen.push(await request.json());
        return ok(salaryDirections({ currentDirectionId: QAITADAN.id }), 201);
      },
    ),
    http.get(`${API}/capacity-norms/applicable`, () => ok(PROJECTS_NORM)),
    http.get(`${API}/employees/${employee.id}`, () => ok(who)),
    http.get(`${API}/users/assignees`, () => ok({ items: [] })),
    http.get(`${API}/specializations`, () => ok(page([]))),
    http.get(`${API}/role-rate-cards`, () =>
      ok(page([CARD, OTHER_ROLE, OWN_ROLE, LEAD_ROLE])),
    ),
    http.get(`${API}/employees/${employee.id}/payment-terms`, ({ request }) => {
      lists.push(new URL(request.url).searchParams);
      return ok(page(terms));
    }),
    http.post(
      `${API}/employees/${employee.id}/payment-terms`,
      async ({ request }) => {
        created.push(await request.json());
        return ok({ ...SALARY, projectRates: { filled: 2, missing: 1 } }, 201);
      },
    ),
    http.post(
      `${API}/employees/${employee.id}/payment-terms/term-1/versions`,
      async ({ request }) => {
        versions.push(await request.json());
        return fail(
          409,
          'PAYMENT_TERMS_EXIST',
          'Оклад или тариф этой области уже действует в указанном периоде',
        );
      },
    ),
  );
  const view = renderWithProviders(<App />, {
    route: `/team/employees/${employee.id}?tab=payment${query}`,
    session: sessionWith(['references.read', 'employees.read', ...permissions]),
  });
  return { ...view, lists, created, versions, chosen };
}

const table = () => screen.findByRole('region', { name: 'Версии условий' });

describe('вкладка «Оплата»', () => {
  it('открывается по адресу и показывает суммы, область и основание', async () => {
    const { user, lists } = setup(['compensation.read']);
    const rows = await table();
    expect(await within(rows).findByText(/Оклад 250 000/)).toBeVisible();
    expect(within(rows).getByText(/Проектов в плане: 4/)).toBeVisible();
    expect(within(rows).getByText('Оклад сотрудника')).toBeVisible();
    expect(within(rows).getByText('Моушн · Adwave')).toBeVisible();
    // Ноль — явная ставка, а не «Не задано»
    expect(within(rows).getByText(/За проект 0/)).toBeVisible();
    expect(within(rows).getByText('Ставка Adwave')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Новые условия' }),
    ).not.toBeInTheDocument();
    expect(
      within(rows).queryByRole('button', { name: 'Новая версия' }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Действующие на дату' }),
    );
    await vi.waitFor(() => {
      expect(lists.at(-1)?.get('date')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  it('отбор по направлению берётся из ссылки и показывает общие условия', async () => {
    const { user, lists } = setup(
      ['compensation.read'],
      SHARED,
      undefined,
      `&direction=${QAITADAN.id}`,
    );
    await table();
    expect(Object.fromEntries(lists.at(-1) ?? [])).toMatchObject({
      directionId: QAITADAN.id,
      includeCommon: 'true',
    });
    expect(screen.getByText(/Показаны и общие условия/)).toBeVisible();

    const section = screen.getByRole('region', { name: 'Условия оплаты' });
    await user.click(
      within(section).getByRole('button', { name: 'Направление' }),
    );
    await user.click(
      await screen.findByRole('option', { name: 'Все направления' }),
    );
    await vi.waitFor(() => {
      expect(lists.at(-1)?.has('directionId')).toBe(false);
    });
    expect(lists.at(-1)?.has('includeCommon')).toBe(false);
  });

  it('рядом с условиями — норматив и переход к назначениям', async () => {
    setup(['compensation.read', 'workload.read']);
    const norms = await screen.findByRole('group', { name: 'Нормативы' });
    expect(
      await within(norms).findAllByText(/Проектов одновременно — 2–3/),
    ).toHaveLength(2);
    expect(
      screen.getByRole('link', { name: 'Открыть назначения' }),
    ).toHaveAttribute('href', expect.stringContaining('tab=workload'));
  });

  it('без права на загрузку нормативов и назначений нет', async () => {
    setup(['compensation.read']);
    await table();
    expect(screen.queryByRole('group', { name: 'Нормативы' })).toBeNull();
    expect(
      screen.queryByRole('link', { name: 'Открыть назначения' }),
    ).toBeNull();
  });

  it('без права на оплату вкладки нет', async () => {
    setup([]);
    expect(
      await screen.findByRole('heading', { name: 'Общие данные' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('tab', { name: 'Оплата' }),
    ).not.toBeInTheDocument();
  });

  it('шаблон базовой ставки заполняет суммы и сохраняется ссылкой', async () => {
    const { user, created } = setup([
      'compensation.read',
      'compensation.write',
      'base_rates.read',
    ]);
    await table();
    await user.click(screen.getByRole('button', { name: 'Новые условия' }));
    const dialog = screen.getByRole('dialog', { name: 'Новые условия оплаты' });
    await user.click(
      await within(dialog).findByRole('button', { name: /Шаблон/ }),
    );
    await user.click(
      await screen.findByRole('option', {
        // Суммы в подписи отличают ставки разных ролей с одной схемой
        name: /^Моушн · Оклад \+ за проект · оклад 300\s000\s₸ \+ 25\s000\s₸ за проект$/,
      }),
    );
    expect(
      within(dialog).getByText(/изменение базовой ставки их не изменит/),
    ).toBeVisible();
    await user.type(within(dialog).getByLabelText(/Основание/), 'Приём');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await vi.waitFor(() => {
      expect(created).toHaveLength(1);
    });
    expect(created[0]).toMatchObject({
      scheme: 'FIXED_PLUS_PER_PROJECT',
      fixedAmount: '300000.00',
      perProjectAmount: '25000.00',
      plannedProjectsPerPerson: 5,
      baseRateCardId: 'card-1',
      specializationId: null,
      directionId: null,
      currency: 'KZT',
      reason: 'Приём',
    });
  });

  it('шаблоны — только ролей сотрудника: чужие и роли без специализации скрыты', async () => {
    const { user } = setup([
      'compensation.read',
      'compensation.write',
      'base_rates.read',
    ]);
    await table();
    await user.click(screen.getByRole('button', { name: 'Новые условия' }));
    const dialog = screen.getByRole('dialog', { name: 'Новые условия оплаты' });
    await user.click(
      await within(dialog).findByRole('button', { name: /Шаблон/ }),
    );
    const names = (await screen.findAllByRole('option')).map(
      (option) => option.textContent,
    );
    // Своя роль есть; дизайнер (чужая специализация) и тимлид (без специализации) скрыты
    expect(names).toEqual([
      'Без шаблона',
      'Моушн · Оклад + за проект · оклад 300\u00a0000\u00a0₸ + 25\u00a0000\u00a0₸ за проект',
      expect.stringMatching(/^Моушн-дизайнер · Оклад/),
    ]);
  });

  describe('специализация и направление', () => {
    const one = { ...employee, directions: [QAITADAN] };
    const openPerProject = async (
      who: typeof employee,
      terms: (typeof SALARY)[],
    ) => {
      const view = setup(
        ['compensation.read', 'compensation.write'],
        who,
        terms,
      );
      await table();
      await view.user.click(
        screen.getByRole('button', { name: 'Новые условия' }),
      );
      const dialog = screen.getByRole('dialog', {
        name: 'Новые условия оплаты',
      });
      await view.user.click(
        within(dialog).getByRole('button', { name: /Схема/ }),
      );
      await view.user.click(
        await screen.findByRole('option', { name: 'За проект' }),
      );
      return { ...view, dialog };
    };
    const field = (dialog: HTMLElement, name: RegExp) =>
      within(dialog).queryByRole('button', { name });

    it('выбирать не из чего — полей нет, ставка на всю работу', async () => {
      const { user, dialog, created } = await openPerProject(one, [SALARY]);
      expect(
        within(dialog).getByText('Ставка действует на всю работу сотрудника.'),
      ).toBeVisible();
      expect(field(dialog, /Специализация/)).toBeNull();
      expect(field(dialog, /Направление/)).toBeNull();
      await user.type(
        within(dialog).getByLabelText(/Ставка за проект/),
        '50000',
      );
      await user.type(within(dialog).getByLabelText(/Основание/), 'Приём');
      await user.click(
        within(dialog).getByRole('button', { name: 'Сохранить' }),
      );
      await vi.waitFor(() => {
        expect(created).toHaveLength(1);
      });
      expect(created[0]).toMatchObject({
        scheme: 'PER_PROJECT',
        specializationId: null,
        directionId: null,
      });
      // Ставка сразу закрепилась в проектах, где её не было; об остальных — подсказка
      expect(
        await screen.findByText(
          /Ставка подставлена в проекты: 2\. Без ставки осталось участий: 1/,
        ),
      ).toBeVisible();
    });

    it('два направления с обычной оплатой — спрашиваем только направление', async () => {
      const { dialog } = await openPerProject(SHARED, [SALARY]);
      expect(field(dialog, /Направление/)).toBeVisible();
      expect(field(dialog, /Специализация/)).toBeNull();
    });

    it('Qaitadan и AdWave — выбирать нечего: условия только для Qaitadan', async () => {
      const { dialog } = await openPerProject(employee, [SALARY]);
      expect(field(dialog, /Направление/)).toBeNull();
      expect(
        within(dialog).getByText(/Действуют только в проектах Qaitadan/),
      ).toBeVisible();
    });

    it('уже есть узкая ставка — поля остаются, иначе её не заменить', async () => {
      const { dialog } = await openPerProject(one, [PER_PROJECT]);
      await vi.waitFor(() => {
        expect(field(dialog, /Специализация/)).toBeVisible();
      });
      expect(field(dialog, /Направление/)).toBeVisible();
    });
  });

  describe('правила ставки Production', () => {
    const openCreate = async () => {
      const view = setup(['compensation.read', 'compensation.write'], {
        ...employee,
        directions: [QAITADAN],
      });
      await table();
      await view.user.click(
        screen.getByRole('button', { name: 'Новые условия' }),
      );
      const dialog = screen.getByRole('dialog', {
        name: 'Новые условия оплаты',
      });
      const choose = async (field: RegExp, option: string) => {
        await view.user.click(
          within(dialog).getByRole('button', { name: field }),
        );
        await view.user.click(
          await screen.findByRole('option', { name: option }),
        );
      };
      const submit = async () => {
        await view.user.type(
          within(dialog).getByLabelText(/Основание/),
          'Согласовано',
        );
        await view.user.click(
          within(dialog).getByRole('button', { name: 'Сохранить' }),
        );
      };
      return { ...view, dialog, choose, submit };
    };

    it('правило выше 100 % появляется вместе с процентом', async () => {
      const { user, dialog, created, choose, submit } = await openCreate();
      await choose(/Схема/, 'За проект');
      await user.type(
        within(dialog).getByLabelText(/Ставка за проект/),
        '80000',
      );
      const overLimit = () =>
        within(dialog).queryByRole('button', { name: /Если процент выше 100/ });
      expect(overLimit()).toBeNull();
      await choose(/Процент для оплаты/, 'Выполнение личного плана');
      expect(overLimit()).toBeVisible();
      await submit();
      await vi.waitFor(() => {
        expect(created).toMatchObject([
          {
            rateBasis: 'CONTRACT_PERIOD',
            payPercentSource: 'PLAN_COMPLETION',
            overLimitRule: 'CAP_AT_100',
            commissionPercent: null,
          },
        ]);
      });
    });

    it('комиссию можно сохранить без события: его уточнят позже', async () => {
      const { user, dialog, created, choose, submit } = await openCreate();
      await choose(/Схема/, 'Комиссия с продаж');
      await submit();
      expect(await within(dialog).findByText('Укажите процент')).toBeVisible();
      expect(created).toHaveLength(0);
      await user.type(within(dialog).getByLabelText(/Процент комиссии/), '5,5');
      await user.click(
        within(dialog).getByRole('button', { name: 'Сохранить' }),
      );
      await vi.waitFor(() => {
        expect(created).toMatchObject([
          {
            scheme: 'COMMISSION',
            commissionPercent: '5.5',
            commissionBase: 'CONFIRMED_AMOUNT',
            commissionEvent: null,
            commissionOnProlongation: false,
            rateBasis: null,
          },
        ]);
      });
    });

    it('показывает, чего не хватает для расчёта', async () => {
      setup(['compensation.read'], employee, [
        { ...PER_PROJECT, rateBasis: null, payPercentSource: null },
      ]);
      const rows = await table();
      expect(await within(rows).findByText('Требует уточнения')).toBeVisible();
      expect(
        within(rows).getByText(/период ставки, источник процента/),
      ).toBeVisible();
    });
  });

  it('новая версия не раньше текущей и показывает конфликт периода', async () => {
    const { user, versions } = setup([
      'compensation.read',
      'compensation.write',
    ]);
    const rows = await table();
    const row = (await within(rows).findByText(/Оклад 250 000/)).closest(
      'tr',
    ) as HTMLElement;
    // Третье действие строки — в меню «⋯»
    await user.click(within(row).getByRole('button', { name: 'Ещё действия' }));
    await user.click(screen.getByRole('menuitem', { name: 'Новая версия' }));
    const dialog = screen.getByRole('dialog', {
      name: 'Новая версия условий',
    });
    const date = within(dialog).getByLabelText(/^Действует с/);
    await user.clear(date);
    await user.type(date, '2026-01-01');
    await user.type(within(dialog).getByLabelText(/Основание/), 'Индексация');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      await within(dialog).findByText('Новая версия начинается позже текущей'),
    ).toBeVisible();
    expect(versions).toHaveLength(0);

    await user.clear(date);
    await user.type(date, '2027-02-01');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      await within(dialog).findByText(/уже действует в указанном периоде/),
    ).toBeVisible();
    expect(versions[0]).toMatchObject({
      scheme: 'FIXED',
      fixedAmount: '250000.00',
      validFrom: '2027-02-01',
      reason: 'Индексация',
    });
    expect(versions[0]).not.toHaveProperty('specializationId');
  });

  it('место общего оклада: предупреждает, пока не выбрано, и сохраняет выбор', async () => {
    const { user, chosen } = setup(
      ['compensation.read', 'compensation.write'],
      SHARED,
    );
    const block = await screen.findByRole('region', {
      name: 'Кто выплачивает оклад',
    });
    expect(
      await within(block).findByText(/ведомость Production нельзя/),
    ).toBeInTheDocument();
    await user.click(
      within(block).getByRole('button', { name: 'Выбрать направление' }),
    );
    const dialog = screen.getByRole('dialog');
    const choose = async (name: string) => {
      await user.click(
        within(dialog).getByRole('button', { name: /^Направление/ }),
      );
      await user.click(within(dialog).getByRole('option', { name }));
    };
    await choose('Второе');
    await choose('Qaitadan');
    await user.type(within(dialog).getByLabelText(/Основание/), 'Решение CEO');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      await screen.findByText('Направление оклада сохранено'),
    ).toBeInTheDocument();
    expect(chosen).toEqual([
      {
        directionId: QAITADAN.id,
        effectiveMonth: '2026-12-01',
        reason: 'Решение CEO',
        expectedVersion: null,
      },
    ]);
  });

  it('место оклада видно и без права менять его; одному направлению выбор не нужен', async () => {
    const view = setup(['compensation.read'], SHARED, [SALARY], '', {
      currentDirectionId: QAITADAN.id,
    });
    const block = await screen.findByRole('region', {
      name: 'Кто выплачивает оклад',
    });
    expect(
      await within(block).findByText(/Оклад за декабрь 2026/),
    ).toBeInTheDocument();
    expect(within(block).queryByRole('button')).not.toBeInTheDocument();
    view.unmount();
    // AdWave обычный оклад не платит: рядом с одним Qaitadan выбирать не из чего
    setup(['compensation.read'], employee);
    await table();
    expect(
      screen.queryByRole('region', { name: 'Кто выплачивает оклад' }),
    ).not.toBeInTheDocument();
  });

  it('только AdWave: обычных условий не задать, прежние видны как история', async () => {
    const rights: Permission[] = ['compensation.read', 'compensation.write'];
    const who = { ...employee, directions: [ADWAVE] };
    const view = setup(rights, who, []);
    expect(
      await screen.findByText(/Сотрудник работает только в AdWave/),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Новые условия' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Версии условий' })).toBeNull();
    view.unmount();
    setup(rights, who, [SALARY]);
    const rows = await table();
    expect(await within(rows).findByText(/Оклад 250 000/)).toBeVisible();
    expect(screen.getByText(/остались для истории/)).toBeVisible();
    expect(within(rows).getByText('В AdWave не действует')).toBeVisible();
    expect(
      within(rows).queryByRole('button', { name: 'Ещё действия' }),
    ).toBeNull();
  });
});
