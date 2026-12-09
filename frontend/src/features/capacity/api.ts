import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  CreateCapacityNormDto,
  CreateCapacityNormVersionDto,
} from '../../shared/api/schema';
import type { StatusFilter } from '../../shared/ui/StatusSelect';

/** Фильтры списка нормативов; поиск и отбор — на сервере. */
export type NormFilter = {
  q?: string;
  status: StatusFilter;
  specializationId?: string;
  directionId?: string;
  metric?: CreateCapacityNormDto['metric'];
  context?: NonNullable<CreateCapacityNormDto['context']>;
  /** Только действующие в этот день */
  date?: string;
};

const byId = (id: string) => ({ params: { path: { id } } });

/**
 * Нормативы загрузки (ТЗ №3 §4.2) — ориентиры, а не лимиты. Здесь только общие
 * (kind=BASE); личные нормативы — в карточке сотрудника.
 */
export const normsApi = {
  key: ['capacity-norms'] as const,
  list: (filter: NormFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/capacity-norms', {
        params: { query: { ...filter, kind: 'BASE', ...page } },
        signal,
      }),
    ),
  history: (id: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/capacity-norms/{id}/history', {
        params: { path: { id }, query: page },
        signal,
      }),
    ),
  create: (body: CreateCapacityNormDto) =>
    unwrap(api.POST('/api/v1/capacity-norms', { body })),
  newVersion: (id: string, body: CreateCapacityNormVersionDto) =>
    unwrap(
      api.POST('/api/v1/capacity-norms/{id}/versions', { ...byId(id), body }),
    ),
  setActive: (id: string, isActive: boolean) =>
    unwrap(
      isActive
        ? api.POST('/api/v1/capacity-norms/{id}/restore', byId(id))
        : api.POST('/api/v1/capacity-norms/{id}/archive', byId(id)),
    ),
};
