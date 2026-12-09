import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  CapacityNormResponse,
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

/** Что именно нормируется: контекст, показатель, единица и период. */
export type NormMeasure = Pick<
  CapacityNormResponse,
  'context' | 'metric' | 'periodCount' | 'periodUnit'
> & { workUnitId: string | null };

/** Запрос применимого норматива сотрудника (ТЗ №3 §5.2). */
export type ApplicableQuery = NormMeasure & {
  employeeId: string;
  specializationId: string;
  directionId: string;
  date: string;
};

type Context = NonNullable<CreateCapacityNormDto['context']>;
type PeriodUnit = NonNullable<CreateCapacityNormDto['periodUnit']>;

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
  /** Действующие в день date: личные сотрудника или общие специализации. */
  onDate: (
    filter:
      | { kind: 'PERSONAL'; employeeId: string; date: string }
      | { kind: 'BASE'; specializationId: string; date: string },
    signal?: AbortSignal,
  ) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/capacity-norms', {
          params: { query: { ...filter, status: 'active', ...page } },
          signal,
        }),
      ),
    ),
  /** Все личные нормативы сотрудника, с архивом и прошлыми версиями. */
  personal: (employeeId: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/capacity-norms', {
        params: {
          query: { kind: 'PERSONAL', employeeId, status: 'all', ...page },
        },
        signal,
      }),
    ),
  /**
   * Выбор делает backend: личный по направлению, личный общий, базовый по
   * направлению, общий базовый. null — подходящего норматива нет.
   */
  applicable: (
    { workUnitId, periodCount, periodUnit, context, ...query }: ApplicableQuery,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/capacity-norms/applicable', {
        params: {
          query: {
            ...query,
            context: context as Context,
            ...(workUnitId ? { workUnitId } : {}),
            ...(periodCount !== null && periodUnit !== null
              ? { periodCount, periodUnit: periodUnit as PeriodUnit }
              : {}),
          },
        },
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
