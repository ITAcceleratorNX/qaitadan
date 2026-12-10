import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  CreateDealDto,
  CreateDealNoteDto,
  CreateDealWithClientDto,
  CreateProposalDto,
  CalculatedProposalDto,
  ConfirmProposalDto,
  DealResponse,
  UpdateDealDto,
} from '../../shared/api/schema';
import type { DealStage } from './stages';

export type DealStatus = NonNullable<DealResponse['status']>;

export type DealFilter = {
  q?: string;
  directionId?: string;
  responsibleUserId?: string;
  clientId?: string;
  createdFrom?: string;
  createdTo?: string;
  stage?: DealStage;
  status?: DealStatus;
};

/** Ключ кэша: после любого действия со сделкой воронка и карточки загружаются заново. */
export const DEALS_KEY = ['deals'] as const;

const byId = (id: string) => ({ params: { path: { id } } });

export const dealsApi = {
  list: (filter: DealFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/deals', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  /** Все сделки фильтра: для Kanban, где колонки считают сами. */
  all: (filter: DealFilter, signal?: AbortSignal) =>
    fetchAll((page) => dealsApi.list(filter, page, signal)),
  get: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/deals/{id}', { ...byId(id), signal })),
  create: (body: CreateDealDto) => unwrap(api.POST('/api/v1/deals', { body })),
  /** Новый клиент и его первая сделка — одной транзакцией. */
  createWithClient: (body: CreateDealWithClientDto) =>
    unwrap(api.POST('/api/v1/deals/with-client', { body })),
  update: (id: string, body: UpdateDealDto) =>
    unwrap(api.PATCH('/api/v1/deals/{id}', { ...byId(id), body })),
  stage: (id: string, version: number, stage: DealStage, comment?: string) =>
    unwrap(
      api.POST('/api/v1/deals/{id}/stage', {
        ...byId(id),
        body: { version, stage, comment },
      }),
    ),
  lose: (id: string, version: number, reasonId: string, comment: string) =>
    unwrap(
      api.POST('/api/v1/deals/{id}/lose', {
        ...byId(id),
        body: { version, reasonId, comment },
      }),
    ),
  reassign: (id: string, version: number, responsibleUserId: string) =>
    unwrap(
      api.PUT('/api/v1/deals/{id}/responsible', {
        ...byId(id),
        body: { version, responsibleUserId },
      }),
    ),
  history: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/deals/{id}/history', { ...byId(id), signal })),
  changes: (id: string, after?: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/deals/{id}/changes', {
        params: { path: { id }, query: { after } },
        signal,
      }),
    ),
  notes: (id: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/deals/{id}/notes', {
          params: { path: { id }, query: page },
          signal,
        }),
      ),
    ),
  addNote: (id: string, body: CreateDealNoteDto) =>
    unwrap(api.POST('/api/v1/deals/{id}/notes', { ...byId(id), body })),
};

export const proposalsApi = {
  fromCalculation: (dealId: string, body: CalculatedProposalDto) =>
    unwrap(
      api.POST('/api/v1/deals/{dealId}/proposals/from-calculation', {
        params: { path: { dealId } },
        body,
      }),
    ),
  preview: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/proposals/{id}/preview', { ...byId(id), signal })),
  confirm: (id: string, body: ConfirmProposalDto) =>
    unwrap(api.POST('/api/v1/proposals/{id}/confirm', { ...byId(id), body })),
  list: (dealId: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/deals/{dealId}/proposals', {
          params: { path: { dealId }, query: page },
          signal,
        }),
      ),
    ),
  create: (dealId: string, body: CreateProposalDto) =>
    unwrap(
      api.POST('/api/v1/deals/{dealId}/proposals', {
        params: { path: { dealId } },
        body,
      }),
    ),
  send: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/proposals/{id}/send', {
        ...byId(id),
        body: { version },
      }),
    ),
  approve: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/proposals/{id}/approve', {
        ...byId(id),
        body: { version },
      }),
    ),
};

/** Действующие причины отказа: архивную выбрать нельзя. */
export const lossReasonsQuery = {
  queryKey: ['references', 'deal-loss-reasons'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/references/deal-loss-reasons', {
          params: { query: { status: 'active', ...page } },
          signal,
        }),
      ),
    ),
  staleTime: 5 * 60_000,
} as const;
