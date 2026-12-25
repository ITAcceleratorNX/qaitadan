import { screen, within } from '@testing-library/react';
import { App } from '../../../app/App';
import type {
  DirectionResponse,
  EffectivePayrollRulesResponse,
  Permission,
} from '../../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../../test/render';
import { API, fail, http, ok, server } from '../../../test/server';
import type { PayrollRules, RulesVersion } from './api';

const RULES: PayrollRules = {
  periodRateCalendar: 'WEEKDAYS',
  monthlyRateCalendar: 'PRODUCTION_CALENDAR',
  salaryHireMonth: 'WORKING_DAYS',
  salaryDismissalMonth: 'WORKING_DAYS',
  salaryChangeMonth: 'WORKING_DAYS',
  percentCarryover: 'RECALCULATE',
  manualPercentNextPeriod: 'REENTER',
  statementSelfApproval: true,
};
const DRAFT: RulesVersion = {
  id: 'rules-2',
  directionId: 'd-production',
  versionNo: 2,
  effectiveMonth: '2027-02-01',
  status: 'DRAFT',
  rules: { ...RULES, salaryHireMonth: 'MANUAL' },
  reason: 'Решение финансиста',
  version: 3,
  createdByName: 'Финансист',
  createdAt: '2026-12-20T10:00:00Z',
  publishedByName: null,
  publishedAt: null,
};
const PUBLISHED: RulesVersion = {
  ...DRAFT,
  id: 'rules-1',
  versionNo: 1,
  effectiveMonth: '2026-12-01',
  status: 'PUBLISHED',
  rules: RULES,
  reason: 'Приказ 1',
  publishedByName: 'Директор',
  publishedAt: '2026-12-21T10:00:00Z',
};
/** С этого месяца уже опубликованы другие правила. */
const LATER = {
  month: '2027-05-01',
  rules: { ...RULES, percentCarryover: 'FIX_AT_CLOSE' } as PayrollRules,
};
const direction = (id: string, name: string, adwavePay: boolean) =>
  ({ id, name, adwavePay, isActive: true }) as DirectionResponse;
const labels = (values: Record<string, string>) =>
  Object.entries(values).map(([code, labelRu]) => ({ code, labelRu }));

function setup(
  permissions: Permission[],
  effective: Partial<EffectivePayrollRulesResponse> = {},
) {
  const created: unknown[] = [];
  const published: unknown[] = [];
  server.use(
    http.get(`${API}/references/directions`, () =>
      ok(
        page([
          direction('d-production', 'Qaitadan', false),
          direction('d-adwave', 'AdWave', true),
        ]),
      ),
    ),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () =>
      ok({
        payrollCalendar: labels({
          WEEKDAYS: 'Все будни',
          PRODUCTION_CALENDAR: 'Без праздников',
        }),
        partialMonthSalary: labels({
          WORKING_DAYS: 'По рабочим дням',
          MANUAL: 'Вносит финансист',
        }),
        percentCarryover: labels({
          RECALCULATE: 'Посчитать позже',
          FIX_AT_CLOSE: 'Зафиксировать',
        }),
        manualPercentNextPeriod: labels({
          REENTER: 'Вносить заново',
          CARRY_OVER: 'Переносить',
        }),
        payrollRuleStatus: labels({ PUBLISHED: 'Опубликована' }),
      }),
    ),
    http.get(`${API}/finance/parameter-sets/on-date`, () =>
      fail(404, 'NOT_FOUND', 'Не найдено'),
    ),
    http.get(`${API}/finance/parameter-sets`, () => ok(page([]))),
    http.get(`${API}/finance/payroll-rules/effective`, ({ request }) => {
      const month = new URL(request.url).searchParams.get('month') ?? '';
      return ok({
        month,
        rules: month >= LATER.month ? LATER.rules : RULES,
        version: null,
        draft: null,
        earliestMonth: null,
        ...effective,
      });
    }),
    http.get(`${API}/finance/payroll-rules`, () =>
      ok(page([DRAFT, PUBLISHED])),
    ),
    http.post(`${API}/finance/payroll-rules`, async ({ request }) => {
      created.push(await request.json());
      return ok(DRAFT, 201);
    }),
    http.post(
      `${API}/finance/payroll-rules/${DRAFT.id}/publish`,
      async ({ request }) => {
        published.push(await request.json());
        return fail(
          409,
          'PAYROLL_RULES_MONTH_LOCKED',
          'Этот месяц уже подтверждён',
        );
      },
    ),
  );
  const view = renderWithProviders(<App />, {
    route: '/finance/settings',
    session: sessionWith([
      'references.read',
      'finance.parameters.read',
      ...permissions,
    ]),
  });
  return { ...view, created, published };
}

const panel = () => screen.findByRole('region', { name: 'Правила зарплаты' });

describe('правила зарплаты', () => {
  it('читателю видны правила месяца и история, без кнопок изменения', async () => {
    setup([]);
    const section = await panel();
    expect(await within(section).findByText(/Начальные правила/)).toBeVisible();
    expect(within(section).getByText('Все будни')).toBeVisible();
    expect(within(section).getByText('Разрешено')).toBeVisible();
    // AdWave здесь нет, поэтому и выбирать направление не из чего
    expect(
      within(section).queryByRole('button', {
        name: 'Направление правил зарплаты',
      }),
    ).not.toBeInTheDocument();
    const history = await within(section).findByRole('list', {
      name: 'Версии правил зарплаты',
    });
    expect(within(history).getAllByRole('listitem')).toHaveLength(1);
    expect(within(history).getByText(/Приказ 1/)).toBeVisible();
    expect(
      within(section).queryByRole('button', { name: 'Изменить правила' }),
    ).not.toBeInTheDocument();
  });

  it('новый черновик начинается с действующих правил и требует основание', async () => {
    const { user, created } = setup(['finance.parameters.write'], {
      earliestMonth: '2027-03-01',
    });
    await user.click(
      await within(await panel()).findByRole('button', {
        name: 'Изменить правила',
      }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Новая версия правил' });
    await user.click(
      await within(dialog).findByRole('button', {
        name: 'Оклад в месяц приёма *',
      }),
    );
    await user.click(screen.getByRole('option', { name: 'Вносит финансист' }));
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(await within(dialog).findByText('Заполните поле')).toBeVisible();
    expect(created).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/Основание/), 'Решение');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await vi.waitFor(() => {
      expect(created).toEqual([
        {
          directionId: 'd-production',
          effectiveMonth: '2027-03-01',
          rules: { ...RULES, salaryHireMonth: 'MANUAL' },
          reason: 'Решение',
          idempotencyKey: expect.any(String) as string,
        },
      ]);
    });
  });

  it('версия продолжает правила выбранного месяца, но не затирает правки', async () => {
    const { user, created } = setup(['finance.parameters.write'], {
      earliestMonth: '2027-03-01',
    });
    await user.click(
      await within(await panel()).findByRole('button', {
        name: 'Изменить правила',
      }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Новая версия правил' });
    const choose = async (field: string, option: string) => {
      await user.click(
        await within(dialog).findByRole('button', { name: `${field} *` }),
      );
      await user.click(screen.getByRole('option', { name: option }));
    };
    await choose('Действуют с месяца', 'июнь 2027');
    expect(await within(dialog).findByText('Зафиксировать')).toBeVisible();

    await choose('Оклад в месяц увольнения', 'Вносит финансист');
    await choose('Действуют с месяца', 'апрель 2027');
    await user.type(within(dialog).getByLabelText(/Основание/), 'Решение');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await vi.waitFor(() => {
      expect(created).toMatchObject([
        {
          effectiveMonth: '2027-04-01',
          rules: { ...LATER.rules, salaryDismissalMonth: 'MANUAL' },
        },
      ]);
    });
  });

  it('черновик показывает, что изменится; отказ сервера виден в форме', async () => {
    const { user, published } = setup(['finance.parameters.activate'], {
      draft: DRAFT,
    });
    const draft = await screen.findByRole('region', {
      name: /^Черновик правил/,
    });
    expect(
      await within(draft).findByText('Сейчас: По рабочим дням'),
    ).toBeVisible();
    expect(within(draft).queryByText('Все будни')).not.toBeInTheDocument();
    expect(
      within(draft).queryByRole('button', { name: 'Изменить черновик' }),
    ).not.toBeInTheDocument();

    await user.click(
      within(draft).getByRole('button', { name: 'Опубликовать' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Опубликовать правила зарплаты?',
    });
    await user.click(
      within(dialog).getByRole('button', { name: 'Опубликовать' }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Этот месяц уже подтверждён',
    );
    expect(published).toEqual([
      {
        version: 3,
        reason: 'Решение финансиста',
        idempotencyKey: expect.any(String) as string,
      },
    ]);
  });
});
