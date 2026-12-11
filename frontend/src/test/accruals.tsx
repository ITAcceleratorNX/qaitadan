import { App } from '../app/App';
import type {
  Accrual,
  AccrualDetail,
  Calculation,
  Comparison,
  Period,
} from '../features/accruals/api';
import type { Permission } from '../shared/api/schema';
import { page, renderWithProviders, sessionWith } from './render';
import { API, HttpResponse, fail, http, ok, server } from './server';

/** Начисления для тестов экранов финансов. Люди и проекты вымышленные. */
export const ENUMS = {
  accrualKind: [
    { code: 'SALARY', labelRu: 'Оклад' },
    { code: 'PROJECT_RATE', labelRu: 'Проектная ставка' },
    { code: 'ADJUSTMENT', labelRu: 'Корректировка' },
  ],
  accrualStatus: [
    { code: 'DRAFT', labelRu: 'Черновик' },
    { code: 'NEEDS_REVIEW', labelRu: 'Требует уточнения' },
    { code: 'APPROVED', labelRu: 'Подтверждено' },
  ],
  accrualBlocker: [
    { code: 'RATE_NOT_AGREED', labelRu: 'Ставка не согласована' },
  ],
  accrualPeriodStatus: [
    { code: 'OPEN', labelRu: 'Открыт' },
    { code: 'CONFIRMED', labelRu: 'Подтверждён' },
  ],
};

export const accrual = (overrides: Partial<Accrual> = {}): Accrual => ({
  id: 'acc-1',
  employeeId: 'emp-1',
  employeeName: 'Сотрудник Первый',
  projectId: 'prj-1',
  projectName: 'Проект Альфа',
  reportingPeriodId: null,
  projectPeriodId: 'pp-1',
  kind: 'PROJECT_RATE',
  status: 'APPROVED',
  accrualMonth: '2026-11-01',
  amount: '150000.00',
  currency: 'KZT',
  fxRate: null,
  fxRateDate: null,
  amountKzt: '150000.00',
  blockerCode: null,
  version: 3,
  createdAt: '2026-11-30T10:00:00.000Z',
  ...overrides,
});

export const APPROVED = accrual();
export const BLOCKED = accrual({
  id: 'acc-2',
  employeeName: 'Сотрудник Второй',
  status: 'NEEDS_REVIEW',
  amount: null,
  amountKzt: null,
  blockerCode: 'RATE_NOT_AGREED',
});

export const period = (overrides: Partial<Period> = {}): Period => ({
  month: '2026-12-01',
  status: 'OPEN',
  version: 2,
  confirmedById: null,
  confirmedAt: null,
  closedById: null,
  closedAt: null,
  reopenReason: null,
  lines: [
    { kind: 'PROJECT_RATE', status: 'DRAFT', count: 2, amountKzt: '300000.00' },
  ],
  blockers: [{ code: 'RATE_NOT_AGREED', count: 1 }],
  ...overrides,
});

export const PREVIEW: Calculation = {
  month: '2026-12-01',
  summary: {
    new: 1,
    changed: 0,
    unchanged: 1,
    diverges: 0,
    stale: 0,
    blocked: 0,
  },
  items: [
    {
      outcome: 'NEW',
      idempotencyKey: 'k-1',
      kind: 'SALARY',
      employeeId: 'emp-3',
      employeeName: 'Сотрудник Третий',
      projectId: null,
      projectPeriodId: null,
      assignmentId: null,
      status: 'DRAFT',
      amount: '400000.00',
      currency: 'KZT',
      blockerCode: null,
      blockers: [],
      factor: '1',
      workingDays: 21,
      monthWorkingDays: 21,
      storedId: null,
      storedStatus: null,
      storedAmount: null,
    },
    {
      outcome: 'UNCHANGED',
      idempotencyKey: 'k-2',
      kind: 'SALARY',
      employeeId: 'emp-4',
      employeeName: 'Без изменений',
      projectId: null,
      projectPeriodId: null,
      assignmentId: null,
      status: 'DRAFT',
      amount: '1.00',
      currency: 'KZT',
      blockerCode: null,
      blockers: [],
      factor: '1',
      workingDays: 21,
      monthWorkingDays: 21,
      storedId: 'x',
      storedStatus: 'DRAFT',
      storedAmount: '1.00',
    },
  ],
};

export const COMPARISON: Comparison = {
  month: '2026-11-01',
  baseMonth: '2026-10-01',
  rows: [
    {
      kind: 'PER_UNIT',
      count: 3,
      amountKzt: '130000.00',
      baseCount: 2,
      baseAmountKzt: '100000.00',
      deltaKzt: '30000.00',
    },
    {
      kind: 'SALARY',
      count: 0,
      amountKzt: '0.00',
      baseCount: 1,
      baseAmountKzt: '50000.00',
      deltaKzt: '-50000.00',
    },
  ],
  total: {
    count: 3,
    amountKzt: '130000.00',
    baseCount: 3,
    baseAmountKzt: '150000.00',
    deltaKzt: '-20000.00',
  },
};

/**
 * Экран «Начисления» с ответами API: реестр, итог, месяц, детализация. Возвращает
 * параметры запросов списка и тела изменяющих запросов.
 */
export function renderAccruals(
  permissions: Permission[],
  {
    current = period(),
    detail = {},
  }: { current?: Period; detail?: Partial<AccrualDetail> } = {},
) {
  const listed: URLSearchParams[] = [];
  const calls: { path: string; body: unknown }[] = [];
  const record = async (request: Request) => {
    calls.push({
      path: new URL(request.url).pathname.replace('/api/v1', ''),
      body: await request.json().catch(() => null),
    });
  };
  let periodReads = 0;
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok(ENUMS)),
    http.get(`${API}/finance/accrual-periods/:month`, () => {
      periodReads += 1;
      return ok(current);
    }),
    http.get(`${API}/finance/accruals/totals`, () =>
      ok({
        count: 2,
        byStatus: [
          { status: 'APPROVED', count: 1, amountKzt: '150000.00' },
          { status: 'NEEDS_REVIEW', count: 1, amountKzt: '0.00' },
        ],
      }),
    ),
    http.get(`${API}/finance/accruals/comparison`, ({ request }) => {
      listed.push(new URL(request.url).searchParams);
      return ok(COMPARISON);
    }),
    http.get(`${API}/finance/accruals/export`, ({ request }) => {
      listed.push(new URL(request.url).searchParams);
      return new HttpResponse('\uFEFFМесяц;Сотрудник\r\n', {
        headers: { 'Content-Type': 'text/csv; charset=utf-8' },
      });
    }),
    http.get(`${API}/finance/accruals/:id`, () =>
      ok({
        ...APPROVED,
        adjustments: [],
        adjustedAmount: '150000.00',
        ...detail,
      }),
    ),
    http.get(`${API}/finance/accruals`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      listed.push(params);
      const status = params.get('status');
      return ok(
        page(
          [APPROVED, BLOCKED].filter((row) => !status || row.status === status),
        ),
      );
    }),
    http.post(
      `${API}/finance/accrual-periods/:month/preview`,
      async ({ request }) => {
        await record(request);
        return ok(PREVIEW);
      },
    ),
    http.post(
      `${API}/finance/accrual-periods/:month/calculate`,
      async ({ request }) => {
        await record(request);
        return ok(PREVIEW);
      },
    ),
    http.post(
      `${API}/finance/accrual-periods/:month/confirm`,
      async ({ request }) => {
        await record(request);
        return fail(409, 'CONFLICT', 'Месяц изменился, обновите данные');
      },
    ),
    http.post(
      `${API}/finance/accruals/:id/adjustments`,
      async ({ request }) => {
        await record(request);
        return ok(
          accrual({ id: 'adj-1', kind: 'ADJUSTMENT', status: 'DRAFT' }),
          201,
        );
      },
    ),
  );
  const view = renderWithProviders(<App />, {
    route: '/finance/accruals',
    session: sessionWith(['references.read', 'accrual.read', ...permissions]),
  });
  return { ...view, listed, calls, periodReads: () => periodReads };
}
