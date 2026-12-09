import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  CreateClientDto,
  CreateContactDto,
  DuplicateProbeDto,
  UpdateClientDto,
  UpdateContactDto,
} from '../../shared/api/schema';
import type { StatusFilter } from '../../shared/ui/StatusSelect';

export type ClientFilter = { q?: string; status: StatusFilter };

/** Ключ кэша: после изменения клиента или контакта списки загружаются заново. */
export const CLIENTS_KEY = ['clients'] as const;

const byId = (id: string) => ({ params: { path: { id } } });

export const clientsApi = {
  list: (filter: ClientFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/clients', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  get: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/clients/{id}', { ...byId(id), signal })),
  create: (body: CreateClientDto) =>
    unwrap(api.POST('/api/v1/clients', { body })),
  update: (id: string, body: UpdateClientDto) =>
    unwrap(api.PATCH('/api/v1/clients/{id}', { ...byId(id), body })),
  /** Телефон и e-mail уходят в теле запроса, не в адресе. */
  duplicates: (body: DuplicateProbeDto, signal?: AbortSignal) =>
    unwrap(api.POST('/api/v1/clients/duplicates', { body, signal })),
};

/** Действующие клиенты для выбора в заявке: только те, что видит пользователь. */
export const activeClientsQuery = {
  queryKey: [...CLIENTS_KEY, 'active-all'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) => clientsApi.list({ status: 'active' }, page, signal)),
} as const;

export const contactsApi = {
  key: (clientId: string) => [...CLIENTS_KEY, clientId, 'contacts'],
  list: (clientId: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/clients/{clientId}/contacts', {
          params: { path: { clientId }, query: page },
          signal,
        }),
      ),
    ),
  create: (clientId: string, body: CreateContactDto) =>
    unwrap(
      api.POST('/api/v1/clients/{clientId}/contacts', {
        params: { path: { clientId } },
        body,
      }),
    ),
  update: (id: string, body: UpdateContactDto) =>
    unwrap(api.PATCH('/api/v1/client-contacts/{id}', { ...byId(id), body })),
};
