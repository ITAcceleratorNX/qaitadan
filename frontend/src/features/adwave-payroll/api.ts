import type {
  AdwaveAdjustmentDto,
  AdwaveOpeningBalanceDto,
  PayrollEmployeeDetailResponse,
  PayrollIssueResponse,
  PayrollRunResponse,
} from '../../shared/api/schema';
import { api, unwrap } from '../../shared/api/client';

/**
 * Предварительный расчёт зарплаты AdWave (ТЗ 2.2). Ответы содержат суммы: запросы
 * чувствительные и не хранятся после ухода со страницы (SENSITIVE).
 */
export type PayrollRun = PayrollRunResponse;
export type PayrollIssue = PayrollIssueResponse;
export type EmployeeDetail = PayrollEmployeeDetailResponse;

export const payrollKey = (month: string) => ['adwave-payroll', month] as const;

export const payrollApi = {
  month: (month: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/months/{month}', {
        params: { path: { month } },
        signal,
      }),
    ),
  refresh: (month: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/refresh', {
        params: { query: { month } },
        signal,
      }),
    ),
  retryRefresh: (month: string) =>
    unwrap(
      api.POST('/api/v1/adwave-payroll/refresh/retry', { body: { month } }),
    ),
  check: (month: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/check', {
        params: { query: { month } },
        signal,
      }),
    ),
  run: (month: string, idempotencyKey: string, expectedVersion?: number) =>
    unwrap(
      api.POST('/api/v1/adwave-payroll/runs', {
        body: { month, idempotencyKey, expectedVersion },
      }),
    ),
  employees: (
    runId: string,
    query: { page: number; incomplete?: boolean },
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/runs/{id}/employees', {
        params: { path: { id: runId }, query: { ...query, limit: 50 } },
        signal,
      }),
    ),
  employee: (runId: string, employeeId: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/runs/{id}/employees/{employeeId}', {
        params: { path: { id: runId, employeeId } },
        signal,
      }),
    ),
  adjustments: (month: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/adwave-payroll/adjustments', {
        params: { query: { month } },
        signal,
      }),
    ),
  adjust: (body: AdwaveAdjustmentDto) =>
    unwrap(api.POST('/api/v1/adwave-payroll/adjustments', { body })),
  openingBalance: (body: AdwaveOpeningBalanceDto) =>
    unwrap(api.PUT('/api/v1/adwave-payroll/opening-balances', { body })),
};
