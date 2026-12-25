import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  CommissionFactsDto,
  CommissionFactsResponse,
  PayrollAdjustmentDto,
  PayrollMonthStateResponse,
  PayrollRecipientResponse,
  PayrollRegistryTotalsResponse,
  ProductionPayrollLineResponse,
  ProductionPayrollRunResponse,
  SalaryAmountDto,
  SalaryAmountResponse,
} from '../../shared/api/schema';

export type MonthState = PayrollMonthStateResponse;
export type Run = ProductionPayrollRunResponse;
export type Recipient = PayrollRecipientResponse;
export type Totals = PayrollRegistryTotalsResponse;
export type Line = ProductionPayrollLineResponse;
/** Общее у строки расчёта и строки ведомости: основание, источники и ссылки. */
export type BasisLine = Omit<
  Line,
  | 'isProtected'
  | 'diverges'
  | 'calculatedAmount'
  | 'divergence'
  | 'previous'
  | 'change'
>;
export type Basis = Line['basis'];
export type LineState = Line['state'];
export type CommissionFacts = CommissionFactsResponse;
export type SalaryAmount = SalaryAmountResponse;

/** Отбор реестра: один и тот же у списка, итогов и расшифровки. */
export type RegistryFilter = {
  projectId?: string;
  employeeId?: string;
  recipientType?: Recipient['recipientType'];
  state?: LineState;
  diverges?: true;
};
type LinesFilter = RegistryFilter & { removed?: true };

export const productionPayrollKey = ['production-payroll'] as const;
export const monthKey = (directionId: string, month: string) =>
  [...productionPayrollKey, 'month', directionId, month] as const;
/** Всё, что читается из одной версии: при новой версии ключ другой. */
export const runKey = (runId: string) =>
  [...productionPayrollKey, 'run', runId] as const;

const ROOT = '/api/v1/finance/production-payroll';
const RUN = `${ROOT}/runs/{id}` as const;
const run = <Q extends object>(id: string, query: Q, signal?: AbortSignal) => ({
  params: { path: { id }, query },
  signal,
});

/**
 * Расчёт зарплаты Production (ТЗ 3.2 §6): месяц, версии, реестр и расшифровка. Все суммы
 * считает сервер; в браузере они только показываются.
 */
export const productionPayrollApi = {
  month: (directionId: string, month: string, signal?: AbortSignal) =>
    unwrap(
      api.GET(`${ROOT}/months/{month}`, {
        params: { path: { month }, query: { directionId } },
        signal,
      }),
    ),
  calculate: (body: {
    directionId: string;
    month: string;
    expectedVersion: number | null;
    idempotencyKey: string;
  }) => unwrap(api.POST(`${ROOT}/runs`, { body })),
  versions: (
    query: { directionId: string; month: string } & PageRequest,
    signal?: AbortSignal,
  ) => unwrap(api.GET(`${ROOT}/runs`, { params: { query }, signal })),
  recipients: (
    id: string,
    query: RegistryFilter & PageRequest,
    signal?: AbortSignal,
  ) => unwrap(api.GET(`${RUN}/recipients`, run(id, query, signal))),
  totals: (id: string, query: RegistryFilter, signal?: AbortSignal) =>
    unwrap(api.GET(`${RUN}/totals`, run(id, query, signal))),
  options: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET(`${RUN}/options`, { params: { path: { id } }, signal })),
  lines: (id: string, query: LinesFilter & PageRequest, signal?: AbortSignal) =>
    unwrap(api.GET(`${RUN}/lines`, run(id, query, signal))),
  adjust: (body: PayrollAdjustmentDto) =>
    unwrap(api.POST(`${ROOT}/adjustments`, { body })),
  cancelAdjustment: (
    id: string,
    body: { readonly version: number; readonly reason: string },
  ) =>
    unwrap(
      api.POST(`${ROOT}/adjustments/{id}/cancel`, {
        params: { path: { id } },
        body,
      }),
    ),
  commission: (periodId: string, signal?: AbortSignal) =>
    unwrap(
      api.GET(`${ROOT}/commissions/{periodId}`, {
        params: { path: { periodId } },
        signal,
      }),
    ),
  confirmCommission: (periodId: string, body: CommissionFactsDto) =>
    unwrap(
      api.PUT(`${ROOT}/commissions/{periodId}`, {
        params: { path: { periodId } },
        body,
      }),
    ),
  salary: (employeeId: string, month: string, signal?: AbortSignal) =>
    unwrap(
      api.GET(`${ROOT}/salaries/{employeeId}/{month}`, {
        params: { path: { employeeId, month } },
        signal,
      }),
    ),
  enterSalary: (employeeId: string, month: string, body: SalaryAmountDto) =>
    unwrap(
      api.PUT(`${ROOT}/salaries/{employeeId}/{month}`, {
        params: { path: { employeeId, month } },
        body,
      }),
    ),
};
