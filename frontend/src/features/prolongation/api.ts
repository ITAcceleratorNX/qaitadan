import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  ProlongationCallDto,
  ProlongationCardDetailResponse,
  ProlongationCardResponse,
  ProlongationDto,
  ProlongationReportDto,
  paths,
} from '../../shared/api/schema';

export type Prolongation = ProlongationCardResponse;
export type ProlongationDetail = ProlongationCardDetailResponse;
export type ProlongationFilter = Omit<
  NonNullable<paths['/api/v1/prolongations']['get']['parameters']['query']>,
  'page' | 'limit'
>;
export type ProlongationState = NonNullable<ProlongationFilter['state']>;

/** Ключ кэша: после любой записи реестр, карточка и проекты загружаются заново. */
export const PROLONGATIONS_KEY = ['prolongations'] as const;
export const prolongationKey = (periodId: string) =>
  [...PROLONGATIONS_KEY, 'card', periodId] as const;

const byPeriod = (periodId: string) => ({ params: { path: { periodId } } });

export const prolongationsApi = {
  list: (filter: ProlongationFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/prolongations', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  get: (periodId: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/prolongations/{periodId}', {
        ...byPeriod(periodId),
        signal,
      }),
    ),
  report: (periodId: string, body: ProlongationReportDto) =>
    unwrap(
      api.PUT('/api/v1/prolongations/{periodId}/report', {
        ...byPeriod(periodId),
        body,
      }),
    ),
  call: (periodId: string, body: ProlongationCallDto) =>
    unwrap(
      api.PUT('/api/v1/prolongations/{periodId}/call', {
        ...byPeriod(periodId),
        body,
      }),
    ),
  /** Итог: «Продлён» создаёт следующий период, «Не продлён» — с причиной. */
  decide: (periodId: string, body: ProlongationDto) =>
    unwrap(
      api.POST('/api/v1/project-periods/{id}/prolongation', {
        params: { path: { id: periodId } },
        body,
      }),
    ),
};

/** Действующие причины непродления: архивную выбрать нельзя. */
export const refusalReasonsQuery = {
  queryKey: ['references', 'prolongation-refusal-reasons'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/references/prolongation-refusal-reasons', {
          params: { query: { status: 'active', ...page } },
          signal,
        }),
      ),
    ),
  staleTime: 5 * 60_000,
} as const;

export const STATE_LABELS: Record<ProlongationState, string> = {
  UPCOMING: 'Предстоящие',
  OVERDUE: 'Просроченные',
  BLOCKED: 'С блокером',
  DECIDED: 'С итогом',
};

export const RESULT_LABELS: Record<string, string> = {
  PENDING: 'Ожидает итога',
  EXTENDED: 'Продлён',
  NOT_EXTENDED: 'Не продлён',
  NOT_APPLICABLE: 'Не применяется',
};

export const PREPARATION_LABELS: Record<string, string> = {
  NOT_STARTED: 'Не начата',
  REPORT_READY: 'Отчёт готов',
  CALL_HELD: 'Созвон проведён',
};

export const BLOCKER_LABELS: Record<string, string> = {
  NO_RESPONSIBLE:
    'Нет ответственного: назначьте в команду роль владельца пролонгации',
  SEVERAL_RESPONSIBLE: 'Несколько ответственных: оставьте одного',
  RESPONSIBLE_WITHOUT_ACCOUNT: 'У ответственного нет учётной записи',
};
