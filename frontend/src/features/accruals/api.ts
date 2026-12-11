import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  AccrualComparisonResponse,
  AccrualDetailResponse,
  AccrualPeriodResponse,
  AccrualResponse,
  EmployeeAccrualGroupResponse,
  MonthCalculationResponse,
} from '../../shared/api/schema';

export type Accrual = AccrualResponse;
export type Comparison = AccrualComparisonResponse;
export type EmployeeAccrualGroup = EmployeeAccrualGroupResponse;
export type AccrualDetail = AccrualDetailResponse;
export type Period = AccrualPeriodResponse;
export type Calculation = MonthCalculationResponse;
export type CalculationItem = Calculation['items'][number];

/** Фильтры реестра: те же уходят в список и в итог, поэтому итог совпадает со списком. */
export type AccrualFilter = {
  accrualMonth?: string;
  kind?: Accrual['kind'];
  status?: Accrual['status'];
  employeeId?: string;
  projectId?: string;
  directionId?: string;
  /** ФИО сотрудника или название проекта */
  q?: string;
};

/**
 * Начисления (ТЗ финансов §7, ADR-29): реестр, итог, детализация, подтверждение основания
 * и корректировки. Суммы и область видимости считает backend.
 */
export const accrualsApi = {
  key: ['finance', 'accruals'] as const,
  list: (filter: AccrualFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/accruals', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  totals: (filter: AccrualFilter, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/accruals/totals', {
        params: { query: filter },
        signal,
      }),
    ),
  /** Суммы по видам за месяц и месяц сравнения: фильтры — те же, что у реестра. */
  comparison: (
    filter: Omit<AccrualFilter, 'accrualMonth'> & {
      month: string;
      baseMonth: string;
    },
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/finance/accruals/comparison', {
        params: { query: filter },
        signal,
      }),
    ),
  /** CSV реестра по тем же фильтрам; колонки расчёта — если видны основания. */
  exportCsv: async (filter: AccrualFilter) => {
    const { data } = await api.GET('/api/v1/finance/accruals/export', {
      params: { query: filter },
      parseAs: 'blob',
    });
    if (!data) throw new Error('Пустой ответ сервера');
    return data;
  },
  get: (id: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/accruals/{id}', {
        params: { path: { id } },
        signal,
      }),
    ),
  confirmBasis: (id: string, version: number, comment: string | null) =>
    unwrap(
      api.POST('/api/v1/finance/accruals/{id}/confirm-basis', {
        params: { path: { id } },
        body: { version, comment },
      }),
    ),
  adjust: (id: string, amount: string, reason: string) =>
    unwrap(
      api.POST('/api/v1/finance/accruals/{id}/adjustments', {
        params: { path: { id } },
        body: { amount, reason },
      }),
    ),
};

const month = (value: string) => ({ params: { path: { month: value } } });

/** Расчётный месяц (ADR-29 D4–D5): предпросмотр, расчёт, подтверждение и закрытие. */
export const periodsApi = {
  key: ['finance', 'accrual-periods'] as const,
  get: (value: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/accrual-periods/{month}', {
        ...month(value),
        signal,
      }),
    ),
  preview: (value: string) =>
    unwrap(
      api.POST('/api/v1/finance/accrual-periods/{month}/preview', month(value)),
    ),
  calculate: (value: string) =>
    unwrap(
      api.POST(
        '/api/v1/finance/accrual-periods/{month}/calculate',
        month(value),
      ),
    ),
  confirm: (value: string, version: number) =>
    unwrap(
      api.POST('/api/v1/finance/accrual-periods/{month}/confirm', {
        ...month(value),
        body: { version },
      }),
    ),
  reopen: (value: string, version: number, reason: string) =>
    unwrap(
      api.POST('/api/v1/finance/accrual-periods/{month}/reopen', {
        ...month(value),
        body: { version, reason },
      }),
    ),
  close: (value: string, version: number) =>
    unwrap(
      api.POST('/api/v1/finance/accrual-periods/{month}/close', {
        ...month(value),
        body: { version },
      }),
    ),
};

/** Начисления сотрудника по месяцам, проектам, видам и статусам. */
export const employeeAccrualsApi = {
  key: (employeeId: string) =>
    ['finance', 'accruals', 'employee', employeeId] as const,
  list: (employeeId: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/employees/{employeeId}/accruals', {
        params: { path: { employeeId }, query: page },
        signal,
      }),
    ),
};
