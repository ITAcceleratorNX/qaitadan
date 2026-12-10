import { api, unwrap } from '../../shared/api/client';
import { fetchAll } from '../../shared/api/page';
import type {
  EventResponse,
  NewEventDto,
  ScheduleEventDto,
  TaskShootDto,
} from '../../shared/api/schema';

export type CalendarEvent = EventResponse;

export const EVENTS_KEY = ['events'] as const;
export const eventKey = (id: string) => [...EVENTS_KEY, 'one', id] as const;

export interface EventRange {
  readonly from: string;
  readonly to: string;
  /** Только события, где участвует текущий пользователь */
  readonly mine: boolean;
  readonly projectId?: string;
}

const byId = (id: string) => ({ params: { path: { id } } });

/** События и стратсессии (ТЗ проектов §6, ADR-27 D8–D9). */
export const eventsApi = {
  /** Все события диапазона: календарь показывает их по дням, без страниц. */
  range: ({ from, to, mine, projectId }: EventRange, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/events', {
          params: {
            query: {
              ...page,
              from,
              to,
              projectId,
              ...(mine ? { participant: 'me' as const } : {}),
            },
          },
          signal,
        }),
      ),
    ),
  /** История событий проекта, новые сверху */
  ofProject: (projectId: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/events', {
          params: { query: { ...page, projectId } },
          signal,
        }),
      ),
    ),
  get: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/events/{id}', { ...byId(id), signal })),
  /** Выезд задачи (ADR-28 D7): одно событие или ни одного */
  shootOf: async (taskId: string, signal?: AbortSignal) => {
    const page = await unwrap(
      api.GET('/api/v1/events', {
        params: { query: { taskId, page: 1, limit: 1 } },
        signal,
      }),
    );
    return page.items[0] ?? null;
  },
  /** Назначить или перенести выезд задачи */
  shoot: (taskId: string, body: TaskShootDto) =>
    unwrap(api.PUT('/api/v1/tasks/{id}/shoot', { ...byId(taskId), body })),
  approveShoot: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/events/{id}/approve-shoot', {
        ...byId(id),
        body: { version },
      }),
    ),
  create: (body: NewEventDto) => unwrap(api.POST('/api/v1/events', { body })),
  schedule: (id: string, body: ScheduleEventDto) =>
    unwrap(api.PATCH('/api/v1/events/{id}', { ...byId(id), body })),
  approve: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/events/{id}/approve', {
        ...byId(id),
        body: { version },
      }),
    ),
  complete: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/events/{id}/complete', {
        ...byId(id),
        body: { version },
      }),
    ),
  cancel: (id: string, version: number, reason: string) =>
    unwrap(
      api.POST('/api/v1/events/{id}/cancel', {
        ...byId(id),
        body: { version, reason },
      }),
    ),
  removeParticipant: (id: string, participantId: string, version: number) =>
    unwrap(
      api.POST('/api/v1/events/{id}/participants/{participantId}/remove', {
        params: { path: { id, participantId } },
        body: { version },
      }),
    ),
};
