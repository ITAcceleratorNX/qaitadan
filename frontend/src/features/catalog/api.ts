import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  CreatePackageDto,
  CreateServiceDto,
  UpdatePackageDto,
  UpdateServiceDto,
} from '../../shared/api/schema';
import type { StatusFilter } from '../../shared/ui/StatusSelect';

export type CatalogFilter = {
  q?: string;
  status: StatusFilter;
  directionId?: string;
};

/** Ключ кэша: после изменения услуги или пакета каталог загружается заново. */
export const CATALOG_KEY = ['catalog'] as const;

const byId = (id: string) => ({ params: { path: { id } } });

/** История цен; date — только версия, действующая в этот день. */
export type PriceQuery = { date?: string };

export const servicesApi = {
  key: [...CATALOG_KEY, 'services'] as const,
  list: (filter: CatalogFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/catalog/services', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  prices: (
    id: string,
    query: PriceQuery,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/catalog/services/{id}/prices', {
        params: { path: { id }, query: { ...query, ...page } },
        signal,
      }),
    ),
  create: (body: CreateServiceDto) =>
    unwrap(api.POST('/api/v1/catalog/services', { body })),
  update: (id: string, body: UpdateServiceDto) =>
    unwrap(api.PATCH('/api/v1/catalog/services/{id}', { ...byId(id), body })),
  setActive: (id: string, isActive: boolean) =>
    unwrap(
      isActive
        ? api.POST('/api/v1/catalog/services/{id}/restore', byId(id))
        : api.POST('/api/v1/catalog/services/{id}/archive', byId(id)),
    ),
};

export const packagesApi = {
  key: [...CATALOG_KEY, 'packages'] as const,
  list: (filter: CatalogFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/catalog/packages', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  get: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/catalog/packages/{id}', { ...byId(id), signal })),
  prices: (
    id: string,
    query: PriceQuery,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/catalog/packages/{id}/prices', {
        params: { path: { id }, query: { ...query, ...page } },
        signal,
      }),
    ),
  create: (body: CreatePackageDto) =>
    unwrap(api.POST('/api/v1/catalog/packages', { body })),
  update: (id: string, body: UpdatePackageDto) =>
    unwrap(api.PATCH('/api/v1/catalog/packages/{id}', { ...byId(id), body })),
  setActive: (id: string, isActive: boolean) =>
    unwrap(
      isActive
        ? api.POST('/api/v1/catalog/packages/{id}/restore', byId(id))
        : api.POST('/api/v1/catalog/packages/{id}/archive', byId(id)),
    ),
};
