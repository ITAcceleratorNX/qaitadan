import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  FinancialParametersInputDto,
  FinancialParametersResponse,
} from '../../shared/api/schema';

export type Profile = FinancialParametersResponse;
type Status = Profile['status'];

/**
 * Общий финансовый профиль агентства (ТЗ №3 §6.2): один для Qaitadan и Adwave.
 * Правка — черновик, публикация — отдельная активация с основанием.
 * Плановую выручку считает backend.
 */
export const profileApi = {
  key: ['finance', 'parameter-sets'] as const,
  /** Действующий в этот день; 404 — профиля на дату нет */
  onDate: (date: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/parameter-sets/on-date', {
        params: { query: { date } },
        signal,
      }),
    ),
  list: (status: Status, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/finance/parameter-sets', {
        params: { query: { status, ...page } },
        signal,
      }),
    ),
  create: (body: FinancialParametersInputDto) =>
    unwrap(api.POST('/api/v1/finance/parameter-sets', { body })),
  update: (id: string, version: number, body: FinancialParametersInputDto) =>
    unwrap(
      api.PATCH('/api/v1/finance/parameter-sets/{id}', {
        params: { path: { id } },
        body: { ...body, version },
      }),
    ),
  activate: (id: string, reason: string) =>
    unwrap(
      api.POST('/api/v1/finance/parameter-sets/{id}/activate', {
        params: { path: { id } },
        body: { reason },
      }),
    ),
};
