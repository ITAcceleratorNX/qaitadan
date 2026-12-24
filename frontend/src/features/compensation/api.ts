import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  CreatePaymentTermDto,
  CreatePaymentTermVersionDto,
  PaymentTermDto,
} from '../../shared/api/schema';
import { EMPLOYEES_KEY } from '../employees/api';

const path = (employeeId: string) => ({ path: { employeeId } });
const byId = (employeeId: string, id: string) => ({
  params: { path: { employeeId, id } },
});

/**
 * Личные условия оплаты сотрудника (ТЗ №3 §5.1, §6.1). Каждое изменение —
 * новая версия: прежняя заканчивается накануне и остаётся в истории.
 */
export const paymentTermsApi = {
  key: (employeeId: string) => [...EMPLOYEES_KEY, employeeId, 'payment-terms'],
  /** date — только условия, действующие в этот день */
  list: (
    employeeId: string,
    date: string | undefined,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/employees/{employeeId}/payment-terms', {
        params: { ...path(employeeId), query: { ...page, date } },
        signal,
      }),
    ),
  /** Индивидуальные условия одного назначения в проекте (ручная ставка) */
  forAssignment: (
    employeeId: string,
    assignmentId: string,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/employees/{employeeId}/payment-terms', {
        params: {
          ...path(employeeId),
          query: { assignmentId, page: 1, limit: 100 },
        },
        signal,
      }),
    ),
  history: (
    employeeId: string,
    id: string,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/employees/{employeeId}/payment-terms/{id}/history', {
        params: { path: { employeeId, id }, query: page },
        signal,
      }),
    ),
  create: (employeeId: string, body: CreatePaymentTermDto) =>
    unwrap(
      api.POST('/api/v1/employees/{employeeId}/payment-terms', {
        params: path(employeeId),
        body,
      }),
    ),
  /** Новая версия той же области с выбранной даты. */
  newVersion: (
    employeeId: string,
    id: string,
    body: CreatePaymentTermVersionDto,
  ) =>
    unwrap(
      api.POST('/api/v1/employees/{employeeId}/payment-terms/{id}/versions', {
        ...byId(employeeId, id),
        body,
      }),
    ),
  /** Исправление ошибки: backend сам ставит дату — с текущего дня. */
  correct: (employeeId: string, id: string, body: PaymentTermDto) =>
    unwrap(
      api.PUT('/api/v1/employees/{employeeId}/payment-terms/{id}', {
        ...byId(employeeId, id),
        body,
      }),
    ),
};

/** Все версии условий сотрудника: по ним видно, заданы ли ставки на часть работы. */
export const allTermsQuery = (employeeId: string) => ({
  queryKey: [...paymentTermsApi.key(employeeId), 'all'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      paymentTermsApi.list(employeeId, undefined, page, signal),
    ),
});

/** Базовые ставки, действующие в день date: шаблоны для личных условий. */
export const rateTemplatesQuery = (date: string) => ({
  queryKey: ['role-rate-cards', 'templates', date],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/role-rate-cards', {
          params: { query: { status: 'active', date, ...page } },
          signal,
        }),
      ),
    ),
});
