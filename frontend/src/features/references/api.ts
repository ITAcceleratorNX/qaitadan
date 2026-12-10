import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  CreateSpecializationDto,
  CreateWorkUnitDto,
  UpdateDirectionDto,
  UpdateSpecializationDto,
  UpdateWorkUnitDto,
} from '../../shared/api/schema';

/** Справочники меняются редко: они загружаются один раз и обновляются через 5 минут. */
const STALE_TIME = 5 * 60_000;

/** Вместе с архивными: они могут остаться в уже созданных записях. */
export const directionsQuery = {
  queryKey: ['references', 'directions'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/references/directions', {
          params: { query: { status: 'all', ...page } },
          signal,
        }),
      ),
    ),
  staleTime: STALE_TIME,
} as const;

export const workUnitsQuery = {
  queryKey: ['references', 'work-units'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/references/work-units', {
          params: { query: { status: 'all', ...page } },
          signal,
        }),
      ),
    ),
  staleTime: STALE_TIME,
} as const;

export const enumLabelsQuery = {
  queryKey: ['references', 'enums'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    unwrap(api.GET('/api/v1/references/enums', { signal })),
  staleTime: Infinity,
} as const;

/** Фильтр списка справочника: поиск и статус, страницы — на сервере. */
export type ReferenceFilter = {
  q?: string;
  status: 'active' | 'archived' | 'all';
};

const byId = (id: string) => ({ params: { path: { id } } });

/** Единицы работ: точность 0 — целое количество, 1–3 знака — дробное. */
export const workUnitsApi = {
  key: ['references', 'work-units', 'table'] as const,
  list: (filter: ReferenceFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/references/work-units', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  create: (body: CreateWorkUnitDto) =>
    unwrap(api.POST('/api/v1/references/work-units', { body })),
  update: (id: string, body: UpdateWorkUnitDto) =>
    unwrap(
      api.PATCH('/api/v1/references/work-units/{id}', { ...byId(id), body }),
    ),
  setActive: (id: string, isActive: boolean) =>
    unwrap(
      isActive
        ? api.POST('/api/v1/references/work-units/{id}/restore', byId(id))
        : api.POST('/api/v1/references/work-units/{id}/archive', byId(id)),
    ),
};

/** Специализации исполнителей. Это не роли CRM и доступа не дают. */
export const specializationsApi = {
  key: ['specializations', 'table'] as const,
  list: (
    filter: ReferenceFilter & { directionId?: string },
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/specializations', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  create: (body: CreateSpecializationDto) =>
    unwrap(api.POST('/api/v1/specializations', { body })),
  update: (id: string, body: UpdateSpecializationDto) =>
    unwrap(api.PATCH('/api/v1/specializations/{id}', { ...byId(id), body })),
  setActive: (id: string, isActive: boolean) =>
    unwrap(
      isActive
        ? api.POST('/api/v1/specializations/{id}/restore', byId(id))
        : api.POST('/api/v1/specializations/{id}/archive', byId(id)),
    ),
};

/** Направления агентства: Qaitadan и Adwave. Новые здесь не создаются (ТЗ №3 §4). */
export const directionsApi = {
  key: ['references', 'directions', 'table'] as const,
  list: (filter: ReferenceFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/references/directions', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  update: (id: string, body: UpdateDirectionDto) =>
    unwrap(
      api.PATCH('/api/v1/references/directions/{id}', { ...byId(id), body }),
    ),
  setActive: (id: string, isActive: boolean) =>
    unwrap(
      isActive
        ? api.POST('/api/v1/references/directions/{id}/restore', byId(id))
        : api.POST('/api/v1/references/directions/{id}/archive', byId(id)),
    ),
};
