import { api, unwrap } from '../../../shared/api/client';
import type { PageRequest } from '../../../shared/api/page';
import type {
  CreatePayrollRulesDto,
  PayrollRulesDto,
  PayrollRulesVersionResponse,
  PublishPayrollRulesDto,
  UpdatePayrollRulesDto,
} from '../../../shared/api/schema';

export type PayrollRules = PayrollRulesDto;
export type RulesVersion = PayrollRulesVersionResponse;

const byId = (id: string) => ({ params: { path: { id } } });

/**
 * Правила зарплаты направления (ADR-35): версия действует с начала месяца.
 * Правка — черновик, публикация — отдельное действие с основанием.
 */
export const payrollRulesApi = {
  key: ['finance', 'payroll-rules'] as const,
  /** Правила месяца, черновик направления и первый доступный для новой версии месяц */
  effective: (directionId: string, month: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/payroll-rules/effective', {
        params: { query: { directionId, month } },
        signal,
      }),
    ),
  list: (directionId: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/payroll-rules', {
        params: { query: { directionId, ...page } },
        signal,
      }),
    ),
  create: (body: CreatePayrollRulesDto) =>
    unwrap(api.POST('/api/v1/finance/payroll-rules', { body })),
  update: (id: string, body: UpdatePayrollRulesDto) =>
    unwrap(
      api.PUT('/api/v1/finance/payroll-rules/{id}', { ...byId(id), body }),
    ),
  publish: (id: string, body: PublishPayrollRulesDto) =>
    unwrap(
      api.POST('/api/v1/finance/payroll-rules/{id}/publish', {
        ...byId(id),
        body,
      }),
    ),
};
