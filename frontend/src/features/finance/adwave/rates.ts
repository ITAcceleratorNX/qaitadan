import type {
  AdwaveRateResponse,
  TermDto,
  TermProposalResponse,
} from '../../../shared/api/schema';
import { api, unwrap } from '../../../shared/api/client';

/**
 * Условия оплаты AdWave сотрудника и ставка назначения (ТЗ 2.1 §4). Ответы содержат суммы:
 * запросы помечаются как чувствительные и не хранятся после ухода со страницы.
 */
export type Rate = AdwaveRateResponse;
export type Grade = NonNullable<TermProposalResponse['grade']>;
export type RoleCode = TermProposalResponse['roleCode'];

export const rateStatus = {
  FIXED: 'Условия закреплены',
  NEEDS_CLARIFICATION: 'Требует уточнения',
} as const;
export const rateReason: Record<NonNullable<Rate['reason']>, string> = {
  NO_PERIOD: 'Дата участия вне периодов проекта',
  NO_EMPLOYEE_TERMS: 'Нет условий сотрудника на дату',
  AMBIGUOUS_TERMS: 'Несколько условий на дату',
  TRANSFER_SOURCE_UNRATED: 'У исходного назначения нет ставки',
  TERMS_NOT_BOUND: 'Условия согласованы: проверьте повторно',
};
export const rateSource: Record<NonNullable<Rate['source']>, string> = {
  EMPLOYEE_TERMS: 'Условия сотрудника',
  TRANSFER: 'Ставка исходного исполнителя',
};

export const termsKey = (employeeId: string) =>
  ['employees', employeeId, 'adwave-terms'] as const;
export const ratesKey = (projectId: string) =>
  ['projects', projectId, 'adwave-rates'] as const;

const employee = (employeeId: string) => ({ params: { path: { employeeId } } });
const byId = (id: string) => ({ params: { path: { id } } });

export const adwaveTerms = {
  list: (employeeId: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/employees/{employeeId}/adwave-terms', {
        ...employee(employeeId),
        signal,
      }),
    ),
  proposal: (
    employeeId: string,
    query: { roleCode: RoleCode; grade?: Grade; date: string },
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/employees/{employeeId}/adwave-terms/proposal', {
        params: { path: { employeeId }, query },
        signal,
      }),
    ),
  save: (employeeId: string, body: TermDto) =>
    unwrap(
      api.POST('/api/v1/employees/{employeeId}/adwave-terms', {
        ...employee(employeeId),
        body,
      }),
    ),
};

export const adwaveRates = {
  forProject: (projectId: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/projects/{id}/adwave-rates', {
        ...byId(projectId),
        signal,
      }),
    ),
  /** Повторная проверка: закреплённая ставка не меняется и не дублируется */
  check: (assignmentId: string) =>
    unwrap(
      api.POST('/api/v1/project-assignments/{id}/adwave-rate/check', {
        ...byId(assignmentId),
      }),
    ),
  issues: (
    query: { projectId?: string; employeeId?: string; page: number },
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/finance/adwave-rates/issues', {
        params: { query: { ...query, limit: 20 } },
        signal,
      }),
    ),
};
