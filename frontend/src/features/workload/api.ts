import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  EmployeeWorkloadResponse,
  WorkloadNormResponse,
} from '../../shared/api/schema';

export type EmployeeWorkload = EmployeeWorkloadResponse;
export type WorkloadNorm = WorkloadNormResponse;
export type NormStatus = WorkloadNorm['status'];

export type WorkloadFilter = {
  directionId?: string;
  q?: string;
  /** Бизнес-дата YYYY-MM-DD */
  date?: string;
  /** Только те, чья оплата в проектах требует уточнения */
  needsClarification?: true;
};

/** Корень ключей: задачник сбрасывает его после сдачи и приёмки. */
export const WORKLOAD_KEY = ['workload'] as const;
export const workloadKey = (filter: WorkloadFilter) =>
  [...WORKLOAD_KEY, 'list', filter] as const;
export const employeeWorkloadKey = (employeeId: string, date: string) =>
  [...WORKLOAD_KEY, 'employee', employeeId, date] as const;

/** Загрузка (ADR-28 D5): активные проекты и персональный план против нормативов. */
export const workloadApi = {
  list: (filter: WorkloadFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/workload', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  employee: (employeeId: string, date: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/workload/employees/{employeeId}', {
        params: { path: { employeeId }, query: { date } },
        signal,
      }),
    ),
};
