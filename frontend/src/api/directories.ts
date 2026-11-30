import { api } from './client';

export type Assignee = {
  id: string;
  fullName: string;
  email: string;
  roles: string[];
};

export type ResponsibleEmployee = {
  id: string;
  fullName: string;
  category: 'STAFF' | 'FREELANCER';
  position?: string | null;
};

export type Service = {
  id: string;
  name: string;
  description: string | null;
  type: 'MONTHLY' | 'ONE_TIME';
  billingUnit: string;
  workScope: string | null;
  unitPrice: string;
  isActive: boolean;
  validFrom?: string | null;
  validTo?: string | null;
  responsibleEmployeeId?: string | null;
  responsibleEmployee?: ResponsibleEmployee | null;
};

export type PackageItem = {
  id?: string;
  source: 'CATALOG' | 'MANUAL';
  serviceId?: string | null;
  name: string;
  workScope?: string | null;
  quantity: string | number;
  unitPrice: string | number;
};

export type Package = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  itemsCount: number;
  estimatedItemsTotal: string;
  isActive: boolean;
  validFrom?: string | null;
  validTo?: string | null;
  items?: PackageItem[];
  responsibleEmployeeId?: string | null;
  responsibleEmployee?: ResponsibleEmployee | null;
};

export type Employee = {
  id: string;
  fullName: string;
  category: 'STAFF' | 'FREELANCER';
  /** null — нет права видеть ставку этого сотрудника */
  baseRate: string | null;
  rateUnit: string | null;
  isActive: boolean;
  specializations: { id: string; name: string }[];
  position?: string | null;
  /** null — поле пустое или скрыто */
  email: string | null;
  phone: string | null;
  notes: string | null;
  managerUserId?: string | null;
  managerUser?: { id: string; fullName: string } | null;
};

export type StatusFilter = 'active' | 'archived' | 'all';

export type Direction = {
  id: string;
  code: string;
  name: string;
  color: string;
  isActive: boolean;
};

/** Вместе с архивными: они могут остаться у уже выданных ролей. */
export function listDirections() {
  return api<{ items: Direction[] }>(
    '/references/directions?status=all&limit=100',
  );
}

export function listServices(params: { q?: string; status?: StatusFilter }) {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.status) qs.set('status', params.status);
  return api<{ items: Service[] }>(`/catalog/services?${qs}`);
}

export function createService(body: Record<string, unknown>) {
  return api<Service>('/catalog/services', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateService(id: string, body: Record<string, unknown>) {
  return api<Service>(`/catalog/services/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function archiveService(id: string) {
  return api<Service>(`/catalog/services/${id}/archive`, { method: 'POST' });
}

export function restoreService(id: string) {
  return api<Service>(`/catalog/services/${id}/restore`, { method: 'POST' });
}

export function listPackages(params: { q?: string; status?: StatusFilter }) {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.status) qs.set('status', params.status);
  return api<{ items: Package[] }>(`/catalog/packages?${qs}`);
}

export function getPackage(id: string) {
  return api<Package>(`/catalog/packages/${id}`);
}

export function getPackageEstimatedTotal(id: string) {
  return api<{
    packageId: string;
    packagePrice: string;
    estimatedItemsTotal: string;
    itemsCount: number;
    note: string;
  }>(`/catalog/packages/${id}/estimated-total`);
}

export function addPackageItem(
  packageId: string,
  body: Record<string, unknown>,
) {
  return api<Package>(`/catalog/packages/${packageId}/items`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updatePackageItem(
  packageId: string,
  itemId: string,
  body: Record<string, unknown>,
) {
  return api<Package>(`/catalog/packages/${packageId}/items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function removePackageItem(packageId: string, itemId: string) {
  return api<Package>(`/catalog/packages/${packageId}/items/${itemId}`, {
    method: 'DELETE',
  });
}

export function getService(id: string) {
  return api<Service>(`/catalog/services/${id}`);
}

export function getEmployee(id: string) {
  return api<Employee>(`/employees/${id}`);
}

export function createPackage(body: Record<string, unknown>) {
  return api<Package>('/catalog/packages', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updatePackage(id: string, body: Record<string, unknown>) {
  return api<Package>(`/catalog/packages/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function archivePackage(id: string) {
  return api<Package>(`/catalog/packages/${id}/archive`, { method: 'POST' });
}

export function restorePackage(id: string) {
  return api<Package>(`/catalog/packages/${id}/restore`, { method: 'POST' });
}

export function listEmployees(params: {
  q?: string;
  status?: StatusFilter;
  category?: 'STAFF' | 'FREELANCER';
}) {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.status) qs.set('status', params.status);
  if (params.category) qs.set('category', params.category);
  return api<{ items: Employee[] }>(`/employees?${qs}`);
}

export function createEmployee(body: Record<string, unknown>) {
  return api<Employee>('/employees', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateEmployee(id: string, body: Record<string, unknown>) {
  return api<Employee>(`/employees/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function archiveEmployee(id: string) {
  return api<Employee>(`/employees/${id}/archive`, { method: 'POST' });
}

export function restoreEmployee(id: string) {
  return api<Employee>(`/employees/${id}/restore`, { method: 'POST' });
}

export function listSpecializations(q?: string) {
  const qs = new URLSearchParams();
  if (q) qs.set('q', q);
  return api<{ items: { id: string; name: string }[] }>(
    `/specializations?${qs}`,
  );
}

export function listAssignees() {
  return api<{ items: Assignee[] }>('/users/assignees');
}
