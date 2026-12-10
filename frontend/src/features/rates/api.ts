import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  CreateRoleRateCardDto,
  CreateRoleRateCardVersionDto,
} from '../../shared/api/schema';
import type { StatusFilter } from '../../shared/ui/StatusSelect';

export type RateFilter = {
  q?: string;
  status: StatusFilter;
  specializationId?: string;
  directionId?: string;
  /** Только действующие в этот день */
  date?: string;
};

const byId = (id: string) => ({ params: { path: { id } } });

/**
 * Базовые ставки специализаций (ТЗ №3 §4, §6.1): шаблон оплаты без привязки к
 * сотруднику. Каждое изменение — новая версия с основанием.
 */
export const ratesApi = {
  key: ['role-rate-cards'] as const,
  list: (filter: RateFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/role-rate-cards', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  history: (id: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/role-rate-cards/{id}/history', {
        params: { path: { id }, query: page },
        signal,
      }),
    ),
  create: (body: CreateRoleRateCardDto) =>
    unwrap(api.POST('/api/v1/role-rate-cards', { body })),
  newVersion: (id: string, body: CreateRoleRateCardVersionDto) =>
    unwrap(
      api.POST('/api/v1/role-rate-cards/{id}/versions', { ...byId(id), body }),
    ),
  setActive: (id: string, isActive: boolean, reason: string) =>
    unwrap(
      isActive
        ? api.POST('/api/v1/role-rate-cards/{id}/restore', {
            ...byId(id),
            body: { reason },
          })
        : api.POST('/api/v1/role-rate-cards/{id}/archive', {
            ...byId(id),
            body: { reason },
          }),
    ),
};
