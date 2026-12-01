import { api } from './client';
import { toQuery, type Page, type PageRequest } from './page';
import type { Reference, StatusFilter } from './references';

/** Общие поля услуги и пакета. */
export type CatalogItem = {
  id: string;
  name: string;
  description: string | null;
  /** null — подходит всем направлениям */
  direction: Reference | null;
  validFrom: string | null;
  validTo: string | null;
  responsibleEmployee: {
    id: string;
    fullName: string;
    category: string;
    position: string | null;
  } | null;
  isActive: boolean;
  /** Нужна для сохранения: если запись уже изменили, backend ответит 409 */
  version: number;
};

export type Service = CatalogItem & {
  type: string;
  billingUnit: string;
  workScope: string | null;
  unitPrice: string;
  workUnit: Reference | null;
  baseVolume: string | null;
};

export type PackageItem = {
  source: string;
  serviceId: string | null;
  name: string;
  workScope: string | null;
  quantity: string;
  unitPrice: string;
  workUnit: Reference | null;
  volume: string | null;
};

/** Пакет в списке: состав приходит только в карточке. */
export type PackageSummary = CatalogItem & {
  price: string;
  itemsCount: number;
  estimatedItemsTotal: string;
};

export type Package = PackageSummary & { items: PackageItem[] };

export type CatalogFilter = {
  q?: string;
  status?: StatusFilter;
  directionId?: string;
};

/** Одинаковые запросы услуг и пакетов. */
function catalogApi<TItem extends CatalogItem>(path: string) {
  return {
    list: <TListed = TItem>(filter: CatalogFilter & PageRequest) =>
      api<Page<TListed>>(`${path}${toQuery(filter)}`),
    get: (id: string) => api<TItem>(`${path}/${id}`),
    create: (body: object) =>
      api<TItem>(path, { method: 'POST', body: JSON.stringify(body) }),
    update: (id: string, body: object) =>
      api<TItem>(`${path}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    setActive: (id: string, isActive: boolean) =>
      api<TItem>(`${path}/${id}/${isActive ? 'restore' : 'archive'}`, {
        method: 'POST',
      }),
  };
}

export const servicesApi = catalogApi<Service>('/catalog/services');
export const packagesApi = catalogApi<Package>('/catalog/packages');
