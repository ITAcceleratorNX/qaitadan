import type {
  StatementChangesResponse,
  StatementMonthResponse,
  StatementResponse,
  StatementRowsResponse,
} from '../../../shared/api/schema';
import { api, unwrap } from '../../../shared/api/client';

/**
 * Ведомости AdWave (ТЗ 2.3–2.4). Ответы содержат суммы: запросы чувствительные и не
 * хранятся после ухода со страницы (SENSITIVE).
 */
export type Statement = StatementResponse;
export type StatementMonth = StatementMonthResponse;
export type StatementRow = StatementRowsResponse['items'][number];
export type StatementChanges = StatementChangesResponse;

export interface RowsFilter {
  employeeId?: string;
  projectId?: string;
  projectRoleId?: string;
  issueCode?: string;
  page: number;
}

export const statementKey = (month: string) =>
  ['adwave-payroll', month, 'statement'] as const;

const path = (id: string) => ({ params: { path: { id } } });

export const statementsApi = {
  month: (month: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/statements/months/{month}', {
        params: { path: { month } },
        signal,
      }),
    ),
  rows: (id: string, filter: RowsFilter, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/statements/{id}/rows', {
        params: { path: { id }, query: { ...filter, limit: 50 } },
        signal,
      }),
    ),
  changes: (id: string, revision: number, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/statements/{id}/changes', {
        params: { path: { id }, query: { revision } },
        signal,
      }),
    ),
  discrepancies: (id: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/statements/{id}/discrepancies', {
        ...path(id),
        signal,
      }),
    ),
  form: (month: string, runId?: string) =>
    unwrap(
      api.POST('/api/v1/adwave-payroll/statements', {
        body: { month, runId },
      }),
    ),
  submit: (id: string, revision: number) =>
    unwrap(
      api.POST('/api/v1/adwave-payroll/statements/{id}/submit', {
        ...path(id),
        body: { revision },
      }),
    ),
  returnToDraft: (id: string, revision: number, reason: string) =>
    unwrap(
      api.POST('/api/v1/adwave-payroll/statements/{id}/return', {
        ...path(id),
        body: { revision, reason },
      }),
    ),
  approve: (id: string, revision: number, idempotencyKey: string) =>
    unwrap(
      api.POST('/api/v1/adwave-payroll/statements/{id}/approve', {
        ...path(id),
        body: { revision, idempotencyKey },
      }),
    ),
  close: (id: string, revision: number, idempotencyKey: string) =>
    unwrap(
      api.POST('/api/v1/adwave-payroll/statements/{id}/close', {
        ...path(id),
        body: { revision, idempotencyKey },
      }),
    ),
  /** Полная версия в XLSX, без фильтров экрана. Статус ведомости не меняется. */
  exportXlsx: async (id: string, revision: number) => {
    const { data } = await api.GET(
      '/api/v1/adwave-payroll/statements/{id}/export',
      { params: { path: { id }, query: { revision } }, parseAs: 'blob' },
    );
    if (!data) throw new Error('Пустой ответ сервера');
    return data;
  },
};

export const STATEMENT_STATUS: Record<string, string> = {
  DRAFT: 'Черновик',
  ON_REVIEW: 'На проверке',
  APPROVED: 'Утверждена',
  CLOSED: 'Закрыта',
};

export const BLOCKER: Record<string, string> = {
  RUN_SUPERSEDED:
    'Версия собрана не из действующего расчёта: сформируйте новую версию',
  RUN_STALE: 'Нужен пересчёт: после расчёта изменились исходные данные',
  RUN_INCOMPLETE:
    'В расчёте есть «Требует уточнения»: исправьте источник и пересчитайте',
  TOTALS_MISMATCH: 'Итог ведомости не совпадает с точными данными расчёта',
};

export const CHANGE: Record<string, string> = {
  ADDED: 'Добавлен',
  REMOVED: 'Исключён',
  CHANGED: 'Изменён',
};

export const CHANGED_FIELD: Record<string, string> = {
  newParts: 'части месяца',
  incoming: 'входящий остаток',
  salary: 'оклад',
  penalties: 'штрафы',
  adjustments: 'корректировки',
  preliminary: 'к выплате',
  future: 'будущие месяцы',
};
