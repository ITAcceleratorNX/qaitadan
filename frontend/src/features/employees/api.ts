import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  CreateEmployeeDto,
  CreatePaymentTermDto,
  EmployeeResponse,
  PaymentTermDto,
  UpdateEmployeeDto,
} from '../../shared/api/schema';
import type { StatusFilter } from '../../shared/ui/StatusSelect';

export type EmployeeFilter = {
  q?: string;
  status: StatusFilter;
  category?: EmployeeResponse['category'];
  directionId?: string;
  managerUserId?: string;
  specializationId?: string;
  level?: NonNullable<EmployeeResponse['specializations'][number]['level']>;
};

/** Ключ кэша: после изменения карточки списки сотрудников загружаются заново. */
export const EMPLOYEES_KEY = ['employees'] as const;

const byId = (id: string) => ({ params: { path: { id } } });

export const employeesApi = {
  list: (filter: EmployeeFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/employees', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  get: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/employees/{id}', { ...byId(id), signal })),
  create: (body: CreateEmployeeDto) =>
    unwrap(api.POST('/api/v1/employees', { body })),
  update: (id: string, body: UpdateEmployeeDto) =>
    unwrap(api.PATCH('/api/v1/employees/{id}', { ...byId(id), body })),
  setActive: (id: string, isActive: boolean) =>
    unwrap(
      isActive
        ? api.POST('/api/v1/employees/{id}/restore', byId(id))
        : api.POST('/api/v1/employees/{id}/archive', byId(id)),
    ),
  setAccount: (id: string, userId: string | null, version: number) =>
    unwrap(
      api.PUT('/api/v1/employees/{id}/account', {
        ...byId(id),
        body: { userId, version },
      }),
    ),
  anonymize: (id: string, reason: string) =>
    unwrap(
      api.POST('/api/v1/employees/{id}/anonymize', {
        ...byId(id),
        body: { reason },
      }),
    ),
};

/** Действующие сотрудники для выбора ответственного. */
export const activeEmployeesQuery = {
  queryKey: [...EMPLOYEES_KEY, 'active-all'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) => employeesApi.list({ status: 'active' }, page, signal)),
} as const;

export const specializationsQuery = {
  queryKey: ['specializations', 'all'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/specializations', {
          params: { query: page },
          signal,
        }),
      ),
    ),
} as const;

/** Активные пользователи: ответственный менеджер и учётная запись сотрудника. */
export const assigneesQuery = {
  queryKey: ['users', 'assignees'],
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    (await unwrap(api.GET('/api/v1/users/assignees', { signal }))).items,
} as const;

const termPath = (employeeId: string) => ({
  params: { path: { employeeId } },
});

export const paymentTermsApi = {
  key: (employeeId: string) => [...EMPLOYEES_KEY, employeeId, 'payment-terms'],
  list: (employeeId: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/employees/{employeeId}/payment-terms', {
        params: { path: { employeeId }, query: page },
        signal,
      }),
    ),
  create: (employeeId: string, body: CreatePaymentTermDto) =>
    unwrap(
      api.POST('/api/v1/employees/{employeeId}/payment-terms', {
        ...termPath(employeeId),
        body,
      }),
    ),
  correct: (employeeId: string, id: string, body: PaymentTermDto) =>
    unwrap(
      api.PUT('/api/v1/employees/{employeeId}/payment-terms/{id}', {
        params: { path: { employeeId, id } },
        body,
      }),
    ),
};
