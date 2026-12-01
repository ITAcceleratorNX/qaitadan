import { api } from './client';
import { toQuery, type Page, type PageRequest } from './page';
import type { Direction, Reference, StatusFilter } from './references';

export type Person = { id: string; fullName: string };

/** Активный пользователь: ответственный менеджер или учётная запись сотрудника. */
export type Assignee = Person & { email: string; roles: string[] };

export type EmployeeCategory = 'STAFF' | 'FREELANCER';

export type EmployeeConsent = {
  givenOn: string;
  basis: string;
  documentRef: string | null;
};

/** Скрытые поля равны null, как и пустые. */
export type Employee = {
  id: string;
  fullName: string;
  category: EmployeeCategory;
  isOrganization: boolean;
  position: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  consent: EmployeeConsent | null;
  account: Person | null;
  managerUser: Person | null;
  specializations: { id: string; name: string }[];
  directions: Pick<Direction, 'id' | 'code' | 'name' | 'color'>[];
  isActive: boolean;
  anonymizedAt: string | null;
  version: number;
};

export type PaymentTermFields = {
  scheme: string;
  fixedAmount: string | null;
  perProjectAmount: string | null;
  unitRate: string | null;
  currency: string;
  comment: string | null;
};

export type PaymentTerm = PaymentTermFields & {
  id: string;
  workUnit: Reference | null;
  validFrom: string;
  validTo: string | null;
};

const send = <T>(method: string, path: string, body?: object) =>
  api<T>(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export function listEmployees(
  filter: {
    q?: string;
    status?: StatusFilter;
    category?: EmployeeCategory;
    directionId?: string;
    managerUserId?: string;
  } & PageRequest,
) {
  return api<Page<Employee>>(`/employees${toQuery(filter)}`);
}

export function createEmployee(body: object) {
  return send<Employee>('POST', '/employees', body);
}

export function updateEmployee(id: string, body: object) {
  return send<Employee>('PATCH', `/employees/${id}`, body);
}

export function setEmployeeActive(id: string, isActive: boolean) {
  const action = isActive ? 'restore' : 'archive';
  return send<Employee>('POST', `/employees/${id}/${action}`);
}

export function setEmployeeAccount(
  id: string,
  body: { userId: string | null; version: number },
) {
  return send<Employee>('PUT', `/employees/${id}/account`, body);
}

export function anonymizeEmployee(id: string, reason: string) {
  return send<Employee>('POST', `/employees/${id}/anonymize`, { reason });
}

export function listPaymentTerms(employeeId: string, page: PageRequest) {
  return api<Page<PaymentTerm>>(
    `/employees/${employeeId}/payment-terms${toQuery(page)}`,
  );
}

export function createPaymentTerm(employeeId: string, body: object) {
  return send<PaymentTerm>(
    'POST',
    `/employees/${employeeId}/payment-terms`,
    body,
  );
}

export function correctPaymentTerm(
  employeeId: string,
  id: string,
  body: object,
) {
  return send<PaymentTerm>(
    'PUT',
    `/employees/${employeeId}/payment-terms/${id}`,
    body,
  );
}

export function listSpecializations(page: PageRequest) {
  return api<Page<{ id: string; name: string }>>(
    `/specializations${toQuery(page)}`,
  );
}

export function listAssignees() {
  return api<{ items: Assignee[] }>('/users/assignees');
}
