import { screen, waitFor, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { saveBlob } from '../../shared/lib/download';
import { PRODUCTION_DIRECTION } from '../../test/productionPayroll';
import {
  selectionOf,
  statementLineOf,
  statementMonthOf,
  statementOf,
  statementRecipientOf,
} from '../../test/productionStatements';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, HttpResponse, ok, server } from '../../test/server';
import type {
  Discrepancy,
  Statement,
  StatementChange,
  StatementEvent,
  StatementLine,
  StatementMonth,
} from './api';

vi.mock('../../shared/lib/download', async (original) => ({
  ...(await original<typeof import('../../shared/lib/download')>()),
  saveBlob: vi.fn(),
}));

const ROOT = `${API}/finance/production-payroll/statements`;
const FINANCE: Permission[] = [
  'references.read',
  'employees.read',
  'accrual.read',
  'accrual.basis.read',
];
const LABELS = {
  payrollStatementStatus: {
    DRAFT: 'Черновик',
    ON_REVIEW: 'На проверке',
    APPROVED: 'Утверждена',
    CLOSED: 'Закрыта',
  },
  payrollStatementSection: {
    CURRENT: 'Начисления месяца',
    INCOMING: 'Входящий остаток',
    FUTURE: 'Будущий остаток',
    SEPARATE: 'Учтён отдельно',
    UNDECIDED: 'Не определено, где учесть оклад',
  },
  payrollStatementAction: { FORMED: 'Сформирована', RETURNED: 'Возвращена' },
  accrualKind: {
    SALARY: 'Оклад',
    PROJECT_RATE: 'Ставка за проект',
    ADJUSTMENT: 'Поправка',
  },
  accrualBlocker: { RATE_NOT_AGREED: 'Ставка не согласована' },
  payrollLineState: { NEEDS_CLARIFICATION: 'Требует уточнения' },
};
const EDITOR = statementRecipientOf({
  accrued: '400000.00',
  salary: '300000.00',
  projectRate: '100000.00',
  incoming: '20000.00',
  payable: '420000.00',
  future: '36000.00',
});
const PARTNER = statementRecipientOf({
  employeeId: 'e-partner',
  employeeName: 'Студия Партнёр',
  recipientType: 'PARTNER',
  accrued: '40000.00',
  payable: '40000.00',
  pieces: '45000.00',
  adjustments: '-5000.00',
});
const eventOf = (fields: Partial<StatementEvent> = {}): StatementEvent => ({
  id: 'ev-1',
  revision: 1,
  action: 'FORMED',
  fromStatus: null,
  toStatus: 'DRAFT',
  reason: null,
  actorName: 'Финансист',
  createdAt: '2026-12-20T09:00:00.000Z',
  ...fields,
});
const discrepancyOf = (fields: Partial<Discrepancy> = {}): Discrepancy => ({
  key: 'project:a-1:p-1:2026-12-01:2026-12',
  kind: 'PROJECT_RATE',
  reason: 'AMOUNT_CHANGED',
  workMonth: '2026-12-01',
  recipient: { id: 'e-editor', name: 'Монтажёр Первый', type: 'EMPLOYEE' },
  project: { id: 'project-1', name: 'ПР-01' },
  approved: '54000.00',
  calculated: '59000.00',
  corrected: '0.00',
  difference: '5000.00',
  gaps: [],
  canCorrect: true,
  correctionMonth: '2027-01-01',
  candidates: [],
  ...fields,
});

/** Backend ведомостей: ответы меняются по ходу теста, запросы запоминаются. */
function backend({
  month = statementMonthOf(statementOf()),
  lines = [],
  events = [eventOf()],
  changes = [],
  discrepancies = [],
}: {
  month?: StatementMonth;
  lines?: StatementLine[];
  events?: StatementEvent[];
  changes?: StatementChange[];
  discrepancies?: Discrepancy[];
} = {}) {
  const current = { month, events };
  const seen: URL[] = [];
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  const read = (path: string, answer: (url: URL) => object) =>
    http.get(`${ROOT}${path}`, ({ request }) => {
      const url = new URL(request.url);
      seen.push(url);
      return ok(answer(url) as never);
    });
  const rowsFor = ({ searchParams }: URL) =>
    [EDITOR, PARTNER].filter(
      (row) =>
        [null, row.recipientType].includes(
          searchParams.get('recipientType') as never,
        ) &&
        (searchParams.get('issues') !== 'true' || row === EDITOR),
    );
  server.use(
    http.get(`${API}/references/directions`, () =>
      ok(
        page([
          PRODUCTION_DIRECTION,
          {
            ...PRODUCTION_DIRECTION,
            id: 'd-adwave',
            name: 'Adwave',
            adwavePay: true,
          },
        ]),
      ),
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
    read('/:id/options', () => ({
      projects: [{ id: 'project-1', name: 'ПР-01' }],
      recipients: [],
    })),
    read('/:id/recipients', (url) => page(rowsFor(url))),
    read('/:id/totals', (url) => selectionOf(rowsFor(url))),
    read('/:id/lines', () => page(lines)),
    read('/:id/events', () => page(current.events)),
    read('/:id/changes', () => page(changes)),
    read('/:id/discrepancies', () => page(discrepancies)),
    read('/:id/carryovers', () => page([])),
    read('/:id/versions', () =>
      page([
        versionOf(statementOf({ revision: 2 })),
        versionOf(statementOf({ composedByName: 'Прежний автор' })),
      ]),
    ),
    http.post(`${ROOT}*`, async ({ request }) => {
      sent.push({
        path: new URL(request.url).pathname.split('/statements')[1] ?? '',
        body: (await request.json()) as Record<string, unknown>,
      });
      return ok(current.month.statement ?? statementOf(), 201);
    }),
  );
  return { current, seen, sent };
}
const versionOf = ({
  revision,
  run,
  totals,
  composedAt,
  composedByName,
}: Statement) => ({ revision, run, totals, composedAt, composedByName });

const open = (query = '', permissions = FINANCE) =>
  renderWithProviders(<App />, {
    route: `/finance/production-statements?month=2026-12-01${query}`,
    session: sessionWith(permissions),
  });
const region = (name: string) => screen.findByRole('region', { name });
const press = (name: string) => screen.findByRole('button', { name });
const keysOf = (sent: { body: Record<string, unknown> }[]) =>
  sent.map(({ body }) => body.idempotencyKey);

describe('Ведомости Production', () => {
  it('без расчёта ведёт к «Начислениям», а не создаёт пустую ведомость', async () => {
    backend({ month: statementMonthOf(null, { run: null, canForm: false }) });
    open();
    expect(
      await screen.findByRole('link', { name: 'Открыть «Начисления»' }),
    ).toHaveAttribute(
      'href',
      '/finance/production-payroll?month=2026-12-01&direction=d-production',
    );
    expect(
      screen.queryByRole('button', { name: 'Сформировать ведомость' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/0\s₸/)).not.toBeInTheDocument();
  });

  it('первая версия: два нажатия — один запрос', async () => {
    const { current, sent } = backend({ month: statementMonthOf(null) });
    let release = () => {};
    server.use(
      http.post(ROOT, async ({ request }) => {
        sent.push({
          path: '',
          body: (await request.json()) as Record<string, unknown>,
        });
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        current.month = statementMonthOf(statementOf());
        return ok(statementOf(), 201);
      }),
    );
    const { user } = open();
    const button = await press('Сформировать ведомость');
    await user.click(button);
    await waitFor(() => {
      expect(button).toBeDisabled();
    });
    await user.click(button);
    release();
    expect(await region('Вся ведомость')).toHaveTextContent('Черновик');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toMatchObject({
      directionId: 'd-production',
      month: '2026-12-01',
      runId: 'run-1',
      expectedRevision: null,
    });
  });

  it('итоги всей ведомости и отбора подписаны отдельно, партнёры не смешаны', async () => {
    backend();
    const { user } = open();
    const whole = await region('Вся ведомость');
    expect(whole).toHaveTextContent(/К выплате сотрудникам420\s000/);
    expect(whole).toHaveTextContent(/Партнёры отдельно: 140\s000/);
    expect(whole).toHaveTextContent('Версия 1 · расчёт версии 3');
    const staff = await region('Сотрудники: ведомость');
    expect(staff).toHaveTextContent(/оклад 300\s000.*проекты 100\s000/);
    expect(within(staff).queryByText('Студия Партнёр')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Итоги отбора' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Проект' }));
    await user.click(screen.getByRole('option', { name: 'ПР-01' }));
    expect(await region('Итоги отбора')).toHaveTextContent(
      'а не всей ведомости',
    );
    expect(whole).toHaveTextContent(/К выплате сотрудникам420\s000/);
  });

  it('показывает все причины сразу, «Показать» отбирает строки, утвердить нельзя', async () => {
    const { seen } = backend({
      month: statementMonthOf(
        statementOf({
          status: 'ON_REVIEW',
          allowedActions: ['RETURN'],
          blockers: ['HAS_GAPS', 'SALARY_DIRECTION_NOT_SET', 'TOTALS_MISMATCH'],
          mismatches: [{ key: 'salary:e-1:2026-12', reason: 'DUPLICATE' }],
          totals: { issueCount: 3, undecidedCount: 1 },
        }),
      ),
    });
    const { user } = open('&person=e-partner');
    const notice = await region('Мешает согласованию');
    expect(notice).toHaveTextContent('Утвердить пока нельзя');
    expect(notice).toHaveTextContent('Требуют уточнения, строк: 2');
    expect(notice).toHaveTextContent('где учесть оклад, строк: 1');
    expect(notice).toHaveTextContent(
      'начисление уже в другой строке: salary:e-1:2026-12',
    );
    expect(
      screen.queryByRole('button', { name: 'Утвердить' }),
    ).not.toBeInTheDocument();
    const [show] = within(notice).getAllByRole('button', { name: 'Показать' });
    if (!show) throw new Error('Нет кнопки «Показать»');
    await user.click(show);
    await waitFor(() => {
      const last = seen
        .filter((url) => url.pathname.endsWith('/totals'))
        .at(-1);
      expect(last?.searchParams.get('issues')).toBe('true');
      expect(last?.searchParams.get('employeeId')).toBeNull();
    });
  });

  it('утверждение: подтверждение называет размер и отбор, повтор после сбоя — с тем же ключом', async () => {
    const { sent } = backend({
      month: statementMonthOf(
        statementOf({
          status: 'ON_REVIEW',
          allowedActions: ['RETURN', 'APPROVE'],
          isMonthOver: false,
        }),
      ),
    });
    server.use(
      http.post(`${ROOT}/st-1/approve`, async ({ request }) => {
        sent.push({
          path: '/st-1/approve',
          body: (await request.json()) as Record<string, unknown>,
        });
        return sent.length === 1
          ? fail(503, 'SERVICE_UNAVAILABLE', 'Сервер недоступен')
          : ok(statementOf({ status: 'APPROVED' }));
      }),
    );
    const { user } = open('&project=project-1');
    for (const attempt of [1, 2]) {
      await user.click(await press('Утвердить'));
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent('Утвердить ведомость за декабрь 2026?');
      expect(dialog).toHaveTextContent(/Сотрудников2/);
      expect(dialog).toHaveTextContent(/К выплате сотрудникам420\s000/);
      expect(dialog).toHaveTextContent(/следующие месяцы36\s000/);
      expect(dialog).toHaveTextContent('На экране включён отбор');
      expect(dialog).toHaveTextContent('Месяц ещё не закончился');
      await user.click(
        within(dialog).getByRole('button', { name: 'Утвердить' }),
      );
      await waitFor(() => {
        expect(sent).toHaveLength(attempt);
      });
      if (attempt === 1)
        expect(await screen.findByText(/Сервер недоступен/)).toBeVisible();
    }
    expect(await screen.findByText('Ведомость утверждена')).toBeVisible();
    expect(sent[0]?.body).toMatchObject({ version: 4 });
    expect(keysOf(sent)[1]).toBe(keysOf(sent)[0]);
  });

  it('прерванная проверка напоминает о себе, пока ведомость не обновили', async () => {
    const { revision } = statementOf();
    const interrupted = eventOf({
      action: 'OUTDATED',
      reason: 'Изменились исходные данные',
      revision,
    });
    backend({ events: [interrupted] });
    const { unmount } = open();
    expect(await screen.findByText('Проверка прервана')).toBeVisible();
    unmount();

    backend({
      month: statementMonthOf(statementOf({ revision: revision + 1 })),
      events: [
        eventOf({ id: 'ev-2', action: 'REFRESHED', revision: revision + 1 }),
        interrupted,
      ],
    });
    const { user } = open();
    await user.click(await screen.findByText('История решений'));
    expect(await screen.findByText(/^Версия 1 · Финансист/)).toBeVisible();
    expect(screen.queryByText('Проверка прервана')).not.toBeInTheDocument();
  });

  it('возврат без комментария не отправляется, причина видна в черновике', async () => {
    const { current, sent } = backend({
      month: statementMonthOf(
        statementOf({ status: 'ON_REVIEW', allowedActions: ['RETURN'] }),
      ),
    });
    const { user } = open();
    await user.click(await press('Вернуть'));
    const dialog = await screen.findByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: 'Вернуть' });
    await user.click(submit);
    expect(sent).toHaveLength(0);
    await user.type(within(dialog).getByLabelText(/Причина/), 'Нет ставки');
    current.month = statementMonthOf(statementOf({ version: 5 }));
    current.events = [
      eventOf({ id: 'ev-2', action: 'RETURNED', reason: 'Нет ставки' }),
    ];
    await user.click(submit);
    expect(
      await screen.findByText('Вернули на доработку', { exact: false }),
    ).toHaveTextContent('Вернули на доработку');
    expect(sent[0]).toMatchObject({
      path: '/st-1/return',
      body: { version: 4, comment: 'Нет ставки' },
    });
  });

  it('устаревшая: видно прежнюю и новую сумму, обновление берёт показанный расчёт', async () => {
    const { sent, seen } = backend({
      month: statementMonthOf(
        statementOf({
          isCurrent: false,
          allowedActions: ['REFRESH'],
          blockers: ['OUTDATED'],
          update: {
            runId: 'run-2',
            runVersionNo: 4,
            changedCount: 1,
            difference: '6666.67',
          },
        }),
      ),
      changes: [
        {
          key: 'project:a-1:p-1:2026-12-01:2026-12',
          kind: 'PROJECT_RATE',
          workMonth: '2026-12-01',
          recipient: {
            id: 'e-editor',
            name: 'Монтажёр Первый',
            type: 'EMPLOYEE',
          },
          project: { id: 'project-1', name: 'ПР-01' },
          before: {
            section: 'CURRENT',
            state: 'CALCULATED',
            amount: '60000.00',
            gaps: [],
          },
          after: {
            section: 'CURRENT',
            state: 'CALCULATED',
            amount: '66666.67',
            gaps: [],
          },
          difference: '6666.67',
        },
      ],
    });
    const { user } = open();
    expect(await region('Мешает согласованию')).toHaveTextContent(
      /строк: 1, к выплате \+6\s666,67/,
    );
    await user.click(screen.getByText('Что изменится после обновления'));
    expect(
      await screen.findByRole('row', {
        name: /60\s000\s₸ 66\s666,67\s₸ \+6\s666,67/,
      }),
    ).toBeVisible();
    expect(
      seen
        .find((url) => url.pathname.endsWith('/changes'))
        ?.searchParams.get('against'),
    ).toBe('RUN');
    await user.click(await press('Обновить'));
    await waitFor(() => {
      expect(sent[0]?.body).toMatchObject({
        runId: 'run-2',
        expectedRevision: 1,
      });
    });
  });

  it('сбой обновления оставляет суммы и время загрузки, отзыв доступа их убирает', async () => {
    const { user } = (backend(), open());
    await region('Сотрудники: ведомость');
    server.use(
      http.get(`${ROOT}/months/:month`, () =>
        fail(503, 'SERVICE_UNAVAILABLE', 'Сервер недоступен'),
      ),
    );
    await user.click(await press('Обновить'));
    expect(await screen.findByText(/Показаны данные на/)).toBeVisible();
    expect(await region('Вся ведомость')).toBeVisible();
    server.use(
      http.get(`${ROOT}/months/:month`, () =>
        fail(403, 'FORBIDDEN', 'Недостаточно прав'),
      ),
    );
    await user.click(await press('Повторить'));
    await waitFor(() => {
      expect(
        screen.queryByRole('region', { name: 'Вся ведомость' }),
      ).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/420\s000/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Сотрудники: ведомость' }),
    ).not.toBeInTheDocument();
  });

  it('расшифровка: перенос, остаток, оклад другой ведомости и место исправления', async () => {
    backend({
      lines: [
        statementLineOf({
          key: 'in',
          section: 'INCOMING',
          amount: '20000.00',
          carryover: {
            statementId: 'st-0',
            sourceMonth: '2026-11-01',
            targetMonth: '2026-12-01',
            amount: '20000.00',
            isAmountFixed: true,
          },
        }),
        statementLineOf({
          key: 'next',
          section: 'FUTURE',
          workMonth: '2027-01-01',
          amount: '36000.00',
          accrualId: null,
        }),
        statementLineOf({
          key: 'away',
          kind: 'SALARY',
          section: 'SEPARATE',
          project: null,
          assignment: null,
          salaryDirection: { id: 'd-adwave', name: 'Adwave' },
        }),
        statementLineOf({
          key: 'gap',
          state: 'NEEDS_CLARIFICATION',
          amount: null,
          gaps: ['RATE_NOT_AGREED'],
          links: {
            projectId: 'project-1',
            taskId: null,
            termsEmployeeId: 'e-editor',
          },
        }),
      ],
    });
    const { user } = open();
    await user.click(await press('Монтажёр Первый'));
    const dialog = await screen.findByRole('dialog');
    const link = (name: RegExp) => within(dialog).findByRole('link', { name });
    expect(await link(/ведомость за ноябрь 2026/)).toHaveAttribute(
      'href',
      '/finance/production-statements?month=2026-11-01&direction=d-production',
    );
    expect(await link(/ведомость за январь 2027/)).toBeVisible();
    expect(dialog).toHaveTextContent(/Будет начислено 36\s000/);
    expect(await link(/ведомость Adwave/)).toHaveAttribute(
      'href',
      '/finance/adwave-payroll?tab=statements&month=2026-12-01',
    );
    expect(await link(/Исправить: условия оплаты сотрудника/)).toHaveAttribute(
      'href',
      '/team/employees/e-editor?tab=payment&direction=d-production',
    );
  });

  it('утверждённая: расхождение закрывают поправкой или связывают готовую', async () => {
    const { sent } = backend({
      month: statementMonthOf(
        statementOf({
          status: 'CLOSED',
          allowedActions: ['EXPORT'],
          closedAt: '2027-01-05T09:00:00.000Z',
          closedByName: 'Директор',
          discrepancies: {
            count: 1,
            unresolvedCount: 0,
            difference: '5000.00',
          },
        }),
      ),
      discrepancies: [
        discrepancyOf({
          candidates: [
            {
              id: 'adj-1',
              month: '2027-01-01',
              amount: '5000.00',
              reason: 'Доплата за ноябрь',
            },
          ],
        }),
      ],
    });
    const { user } = open();
    expect(await region('Вся ведомость')).toHaveTextContent('Директор');
    expect(
      screen.queryByRole('button', {
        name: /Обновить|Утвердить|Закрыть месяц/,
      }),
    ).not.toBeInTheDocument();
    const fix = await press('Исправить: Монтажёр Первый');
    await user.click(fix);
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/\+5\s000 ₸ войдёт в январь 2027/);
    await user.click(within(dialog).getByRole('button', { name: 'Связать' }));
    expect(
      await screen.findByText('Поправка связана с расхождением'),
    ).toBeVisible();
    await user.click(fix);
    dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Причина/), 'Поздний ролик');
    await user.click(
      within(dialog).getByRole('button', { name: 'Внести поправку' }),
    );
    expect(await screen.findByText('Поправка сохранена')).toBeVisible();
    const line = {
      lineKey: 'project:a-1:p-1:2026-12-01:2026-12',
      amount: '5000.00',
    };
    expect(sent).toMatchObject([
      {
        path: '/st-1/corrections/existing',
        body: { ...line, adjustmentId: 'adj-1' },
      },
      {
        path: '/st-1/corrections',
        body: { ...line, month: '2027-01-01', reason: 'Поздний ролик' },
      },
    ]);
  });

  it('прежняя версия: без решений, выгружается именно она', async () => {
    const { seen } = backend({
      month: statementMonthOf(statementOf({ revision: 2 })),
    });
    server.use(
      http.get(`${ROOT}/st-1/export`, ({ request }) => {
        seen.push(new URL(request.url));
        return new HttpResponse('xlsx', {
          headers: {
            'Content-Disposition':
              'attachment; filename="payroll_QAITADAN_2026-12_v1_preliminary.xlsx"',
          },
        });
      }),
    );
    const { user } = open('&revision=1');
    expect(await region('Вся ведомость')).toHaveTextContent('Прежний автор');
    expect(screen.getByText(/Показана прежняя версия/)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Отправить на проверку' }),
    ).not.toBeInTheDocument();
    await user.click(await press('Скачать Excel'));
    await waitFor(() => {
      expect(saveBlob).toHaveBeenCalledWith(
        expect.anything(),
        'payroll_QAITADAN_2026-12_v1_preliminary.xlsx',
      );
    });
    expect(
      seen
        .find((url) => url.pathname.endsWith('/export'))
        ?.searchParams.get('revision'),
    ).toBe('1');
    await user.click(await press('К действующей'));
    expect(await press('Отправить на проверку')).toBeEnabled();
  });

  it('без права на основания имена не раскрываются, экран не спрашивает закрытое', async () => {
    const { seen } = backend();
    open(
      '',
      FINANCE.filter((permission) => permission !== 'accrual.basis.read'),
    );
    const staff = await region('Сотрудники: ведомость');
    expect(
      within(staff).queryByRole('button', { name: 'Монтажёр Первый' }),
    ).not.toBeInTheDocument();
    expect(
      seen.some((url) =>
        /lines|changes|carryovers|discrepancies/.test(url.pathname),
      ),
    ).toBe(false);
  });
});
