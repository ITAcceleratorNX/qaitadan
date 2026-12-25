import { screen, waitFor, within } from '@testing-library/react';
import { App } from '../../app/App';
import type {
  Permission,
  ProductionPayrollLineResponse,
} from '../../shared/api/schema';
import {
  lineOf,
  monthOfRun,
  PRODUCTION_DIRECTION,
  recipientOf,
  runOf,
  totalsOf,
} from '../../test/productionPayroll';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';
import type { MonthState, Recipient } from './api';

const ROOT = `${API}/finance/production-payroll`;
const FINANCE: Permission[] = [
  'references.read',
  'employees.read',
  'accrual.read',
  'accrual.basis.read',
];
const LABELS = {
  payrollLineState: {
    CALCULATED: 'Рассчитано',
    NEEDS_CLARIFICATION: 'Требует уточнения',
    AWAITING_EVENT: 'Ожидает события',
    NOT_APPLICABLE: 'Не применяется',
  },
  accrualBlocker: {
    DURATION_MISSING: 'У ролика нет длительности',
    SALARY_PARTIAL_MONTH: 'Не внесена сумма оклада за неполный месяц',
  },
  accrualKind: {
    SALARY: 'Оклад',
    PROJECT_RATE: 'Ставка за проект',
    COMMISSION: 'Комиссия',
    ADJUSTMENT: 'Поправка',
  },
  accrualPeriodStatus: { CONFIRMED: 'Подтверждён' },
};
const EDITOR = recipientOf({
  salary: '300000.00',
  projectRate: '60000.00',
  variable: '60000.00',
  total: '360000.00',
  calculated: 2,
  needsClarification: 1,
  isComplete: false,
  isSalaryShared: true,
});
const PARTNER = recipientOf({
  employeeId: 'e-partner',
  employeeName: 'Студия Партнёр',
  recipientType: 'PARTNER',
  pieces: '45000.00',
  adjustments: '-5000.00',
  variable: '40000.00',
  total: '40000.00',
  calculated: 2,
});

/** Фильтр не задан или совпал. */
const matches = (value: string, wanted: string | null) =>
  wanted === null || wanted === value;

/** Backend расчёта: состояние и строки меняются по ходу теста, запросы запоминаются. */
function backend({
  month = monthOfRun(runOf()),
  rows = [EDITOR, PARTNER],
  lines = [],
}: {
  month?: MonthState;
  rows?: Recipient[];
  lines?: ProductionPayrollLineResponse[];
} = {}) {
  const current = { month, rows, lines };
  const seen: URL[] = [];
  const sent: { url: string; body: unknown }[] = [];
  const read = (path: string, answer: (url: URL) => object) =>
    http.get(`${ROOT}${path}`, ({ request }) => {
      const url = new URL(request.url);
      seen.push(url);
      return ok(answer(url) as never);
    });
  const recipientsFor = ({ searchParams }: URL) =>
    current.rows.filter(
      (row) =>
        matches(row.recipientType, searchParams.get('recipientType')) &&
        matches(row.employeeId, searchParams.get('employeeId')) &&
        (searchParams.get('state') !== 'NEEDS_CLARIFICATION' ||
          row.needsClarification > 0),
    );
  server.use(
    http.get(`${API}/references/directions`, () =>
      ok(page([PRODUCTION_DIRECTION])),
    ),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () =>
      ok(
        Object.fromEntries(
          Object.entries(LABELS).map(([name, values]) => [
            name,
            Object.entries(values).map(([code, labelRu]) => ({
              code,
              labelRu,
            })),
          ]),
        ),
      ),
    ),
    read('/months/:month', () => current.month),
    read('/runs', () => page([runOf({ id: 'run-2', versionNo: 2 }), runOf()])),
    read('/runs/:id/options', () => ({
      projects: [{ id: 'project-1', name: 'ПР-01' }],
      recipients: [],
    })),
    read('/runs/:id/recipients', (url) => page(recipientsFor(url))),
    read('/runs/:id/totals', (url) =>
      totalsOf(recipientsFor(url), {
        total: '400000.00',
        excluded: 1,
        needsClarification: 1,
        change: current.month.run?.versionNo === 2 ? '6666.67' : null,
      }),
    ),
    read('/runs/:id/lines', (url) =>
      page(url.searchParams.get('removed') ? [] : current.lines),
    ),
    http.post(`${ROOT}/*`, async ({ request }) => {
      sent.push({ url: request.url, body: await request.json() });
      return ok({}, 201);
    }),
    http.put(`${ROOT}/*`, async ({ request }) => {
      sent.push({ url: request.url, body: await request.json() });
      return ok({});
    }),
  );
  return { current, seen, sent };
}
const open = (query = '', permissions = FINANCE) =>
  renderWithProviders(<App />, {
    route: `/finance/production-payroll?month=2026-12-01${query}`,
    session: sessionWith(permissions),
  });
const table = (name: string) => screen.findByRole('region', { name });

describe('Начисления Production', () => {
  it('первый запуск: один запрос на два нажатия, потом реестр', async () => {
    const { current, sent } = backend({ month: monthOfRun(null) });
    let release = () => {};
    server.use(
      http.post(`${ROOT}/runs`, async ({ request }) => {
        sent.push({ url: request.url, body: await request.json() });
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        current.month = monthOfRun(runOf());
        return ok(runOf(), 201);
      }),
    );
    const { user } = open();
    const button = await screen.findByRole('button', { name: 'Рассчитать' });
    await user.click(button);
    expect(await screen.findByText(/Считаем оклады/)).toBeVisible();
    expect(button).toBeDisabled();
    await user.click(button);
    release();
    expect(
      await screen.findByRole('button', { name: 'Пересчитать' }),
    ).toBeEnabled();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toMatchObject({
      directionId: 'd-production',
      month: '2026-12-01',
      expectedVersion: null,
    });
  });

  it('повтор после потерянного ответа идёт с тем же ключом, новый запуск — с новым', async () => {
    const { sent } = backend();
    const answers = [
      () => fail(503, 'SERVICE_UNAVAILABLE', 'Сервер недоступен'),
      () => ok(runOf(), 201),
      () => ok(runOf(), 201),
    ];
    server.use(
      http.post(`${ROOT}/runs`, async ({ request }) => {
        sent.push({ url: request.url, body: await request.json() });
        return (answers[sent.length - 1] ?? (() => ok(runOf())))();
      }),
    );
    const { user } = open();
    const button = await screen.findByRole('button', { name: 'Пересчитать' });
    for (const count of [1, 2, 3]) {
      await user.click(button);
      await waitFor(() => {
        expect(sent).toHaveLength(count);
        expect(button).toBeEnabled();
      });
    }
    const keys = sent.map(
      ({ body }) => (body as { idempotencyKey: string }).idempotencyKey,
    );
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('реестр: сотрудники и партнёры отдельно, неполный итог помечен', async () => {
    backend();
    open();
    const staff = await table('Сотрудники: начисления');
    const editor = within(staff).getByRole('row', { name: /Монтажёр Первый/ });
    expect(editor).toHaveTextContent('неполный итог');
    expect(editor).toHaveTextContent('общий с другим направлением');
    expect(editor).toHaveTextContent('Требует уточнения: 1');
    expect(within(staff).queryByText('Студия Партнёр')).not.toBeInTheDocument();
    const partners = await table('Партнёры: начисления');
    expect(
      within(partners).getByRole('row', { name: /Студия Партнёр/ }),
    ).toHaveTextContent(/45\s000.*−5\s000.*40\s000/);
    const totals = screen.getByRole('region', { name: 'Итоги начислений' });
    expect(totals).toHaveTextContent('Неполный итог');
    expect(totals).toHaveTextContent('Не вошли в сумму: требуют уточнения — 1');
    expect(totals).toHaveTextContent(/общие оклады300\s000/);
  });

  it('фильтр «Требует уточнения» сохраняется после пересчёта, разница видна', async () => {
    const { current, seen } = backend();
    server.use(
      http.post(`${ROOT}/runs`, () => {
        const run = runOf({ id: 'run-2', versionNo: 2 });
        current.month = monthOfRun(run);
        current.rows = [
          { ...EDITOR, total: '366666.67', change: '6666.67' },
          PARTNER,
        ];
        return ok(run, 201);
      }),
    );
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: 'Требуют действий: 1' }),
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('region', { name: 'Партнёры: начисления' }),
      ).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Пересчитать' }));
    await waitFor(() => {
      expect(
        screen.getByRole('row', { name: /Монтажёр Первый/ }),
      ).toHaveTextContent(/\+6\s666,67/);
    });
    expect(
      screen.getByRole('button', { name: 'Статус начислений' }),
    ).toHaveTextContent('Требует уточнения');
    const last = seen
      .filter(({ pathname }) => pathname.endsWith('/run-2/totals'))
      .at(-1);
    expect(last?.searchParams.get('state')).toBe('NEEDS_CLARIFICATION');
  });

  it('расшифровка: причина ведёт к источнику, закрытое место только названо', async () => {
    const gap = (key: string, taskId: string | null) =>
      lineOf({
        key,
        kind: 'PER_UNIT',
        state: 'NEEDS_CLARIFICATION',
        amount: null,
        gaps: ['DURATION_MISSING'],
        accrualId: null,
        task: { id: `task-${key}`, title: `Ролик ${key}` },
        links: { projectId: null, taskId, termsEmployeeId: null },
      });
    backend({ lines: [gap('А', 'task-А'), gap('Б', null)] });
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: 'Монтажёр Первый' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Монтажёр Первый',
    });
    expect(await within(dialog).findByText('ПР-01')).toBeVisible();
    expect(within(dialog).getByText('Роль: Монтажёр')).toBeVisible();
    expect(
      within(dialog).getByRole('link', { name: 'Исправить: принятая работа' }),
    ).toHaveAttribute('href', '/tasks/task-А');
    expect(
      within(dialog).getByText(/Где исправить: принятая работа/),
    ).toBeVisible();
  });

  it('без права на основания имена не открываются и строки не запрашиваются', async () => {
    const { seen } = backend();
    open('', ['references.read', 'accrual.read']);
    const staff = await table('Сотрудники: начисления');
    expect(within(staff).getByText('Монтажёр Первый')).toBeVisible();
    expect(
      within(staff).queryByRole('button', { name: 'Монтажёр Первый' }),
    ).not.toBeInTheDocument();
    expect(seen.some(({ pathname }) => pathname.endsWith('/lines'))).toBe(
      false,
    );
  });

  it('поправка к утверждённой строке: сумма разницы подставлена, ссылка на строку уходит', async () => {
    const { sent } = backend({
      lines: [
        lineOf({
          amount: '60000.00',
          accrualStatus: 'APPROVED',
          isProtected: true,
          diverges: true,
          calculatedAmount: '66666.67',
          divergence: { reason: 'AMOUNT_CHANGED', gaps: [] },
        }),
      ],
    });
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: 'Монтажёр Первый' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Внести поправку' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Поправка: Монтажёр Первый',
    });
    expect(within(dialog).getByLabelText(/Сумма со знаком/)).toHaveValue(
      '6666.67',
    );
    expect(dialog).toHaveTextContent(/станет 366\s666,67/);
    await user.type(within(dialog).getByLabelText(/Причина/), 'Доплата');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.url).toMatch(/\/adjustments$/);
    expect(sent[0]?.body).toMatchObject({
      accrualId: 'accrual-1',
      employeeId: 'e-editor',
      month: '2026-12-01',
      amount: '6666.67',
      reason: 'Доплата',
    });
  });

  it('снятие поправки уходит с её версией', async () => {
    const { sent } = backend({
      lines: [
        lineOf({
          key: 'adjustment:accrual-9',
          kind: 'ADJUSTMENT',
          amount: '-5000.00',
          accrualId: 'accrual-9',
          accrualVersion: 3,
          project: null,
          assignment: null,
          basis: {
            adjustment: {
              amount: '-5000.00',
              reason: 'Брак',
              sourceKey: null,
            },
          },
        }),
      ],
    });
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: 'Студия Партнёр' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Снять поправку' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Снять поправку',
    });
    await user.type(within(dialog).getByLabelText(/Причина/), 'Ошибка');
    await user.click(within(dialog).getByRole('button', { name: 'Снять' }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.url).toMatch(/\/adjustments\/accrual-9\/cancel$/);
    expect(sent[0]?.body).toEqual({ version: 3, reason: 'Ошибка' });
  });

  it('оклад за неполный месяц: исправляют прямо из причины', async () => {
    const { sent } = backend({
      lines: [
        lineOf({
          kind: 'SALARY',
          state: 'NEEDS_CLARIFICATION',
          amount: null,
          gaps: ['SALARY_PARTIAL_MONTH'],
          project: null,
          period: null,
          assignment: null,
        }),
      ],
    });
    server.use(
      http.get(`${ROOT}/salaries/e-editor/2026-12-01`, () =>
        ok({
          employeeId: 'e-editor',
          employeeName: 'Монтажёр Первый',
          month: '2026-12-01',
          current: null,
          versions: [],
        }),
      ),
    );
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: 'Монтажёр Первый' }),
    );
    await user.click(
      await screen.findByRole('button', {
        name: 'Исправить: оклад за неполный месяц',
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Оклад за декабрь 2026',
    });
    await user.type(
      await within(dialog).findByLabelText(/Оклад за месяц/),
      '150 000,50',
    );
    await user.type(within(dialog).getByLabelText(/Основание/), 'Приказ');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).toEqual({
      expectedVersion: null,
      amount: '150000.50',
      reason: 'Приказ',
    });
  });

  it('прежняя версия: предупреждение, без действий, возврат к действующей', async () => {
    const { seen } = backend({
      month: monthOfRun(runOf({ id: 'run-2', versionNo: 2 })),
    });
    const { user } = open('&version=run-1');
    expect(
      await screen.findByText(/Показана прежняя версия расчёта/),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Пересчитать' }),
    ).not.toBeInTheDocument();
    expect(seen.some(({ pathname }) => pathname.includes('/runs/run-1/'))).toBe(
      true,
    );
    await user.click(screen.getByRole('button', { name: 'К действующей' }));
    expect(
      await screen.findByRole('button', { name: 'Пересчитать' }),
    ).toBeVisible();
  });

  it('сбой обновления: прежний результат остаётся и назван неактуальным', async () => {
    backend({
      month: monthOfRun(runOf(), {
        state: 'FAILED',
        errorCode: 'INTERNAL_ERROR',
        nextAttemptAt: '2026-12-20T09:00:00.000Z',
      }),
    });
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Обновить не удалось, показан последний успешный результат (код INTERNAL_ERROR)',
    );
    expect(await table('Сотрудники: начисления')).toBeVisible();
  });

  it('подтверждённый месяц: пересчёта нет, суммы видны', async () => {
    backend({
      month: monthOfRun(runOf(), {
        state: 'LOCKED',
        periodStatus: 'CONFIRMED',
        isMonthOpen: false,
      }),
    });
    open();
    expect(await screen.findByText('Подтверждён')).toBeVisible();
    expect(await table('Сотрудники: начисления')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Пересчитать' }),
    ).not.toBeInTheDocument();
  });

  it('чужая версия: данные недоступны без подробностей', async () => {
    backend();
    server.use(
      http.get(`${ROOT}/runs/:id/totals`, () =>
        fail(404, 'NOT_FOUND', 'Не найдено'),
      ),
    );
    open('&version=foreign');
    expect(await screen.findByText('Данные недоступны')).toBeVisible();
  });
});
