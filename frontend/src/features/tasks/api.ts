import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  EditTaskDto,
  NewTaskDto,
  ReassignTaskDto,
  SubmitOnBehalfDto,
  SubmitTaskDto,
  TaskResponse,
  UploadTaskFileDto,
} from '../../shared/api/schema';

export type Task = TaskResponse;
export type TaskStatus = Task['status'];

/** Фильтр списка задач: те же параметры, что у GET /tasks. */
export type TaskFilter = {
  q?: string;
  projectId?: string;
  directionId?: string;
  assignee?: 'me';
  assigner?: 'me';
  /** Несколько статусов через запятую */
  statuses?: string;
  overdue?: boolean;
  dueFrom?: string;
  dueTo?: string;
  sort?:
    | 'dueAt'
    | '-dueAt'
    | 'createdAt'
    | '-createdAt'
    | 'updatedAt'
    | '-updatedAt';
};

export const TASKS_KEY = ['tasks'] as const;
export const tasksKey = (filter: TaskFilter) =>
  [...TASKS_KEY, 'list', filter] as const;
export const taskKey = (id: string) => [...TASKS_KEY, 'one', id] as const;
export const taskPartKey = (id: string, part: string) =>
  [...TASKS_KEY, 'one', id, part] as const;
export const taskOptionsKey = (projectId: string) =>
  [...TASKS_KEY, 'options', projectId] as const;

const byId = (id: string) => ({ params: { path: { id } } });

/** Задачник (ADR-28): постановка, сдача версий, проверка и приёмка. */
export const tasksApi = {
  list: (filter: TaskFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/tasks', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  /** Все задачи фильтра — для доски: на ней видно сразу все колонки. */
  all: (filter: TaskFilter, signal?: AbortSignal) =>
    fetchAll((page) => tasksApi.list(filter, page, signal)),
  get: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/tasks/{id}', { ...byId(id), signal })),
  /** Кому можно поставить задачу по проекту и сколько объёма у него свободно. */
  options: (projectId: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/tasks/options', {
        params: { query: { projectId } },
        signal,
      }),
    ),
  create: (body: NewTaskDto) => unwrap(api.POST('/api/v1/tasks', { body })),
  edit: (id: string, body: EditTaskDto) =>
    unwrap(api.PATCH('/api/v1/tasks/{id}', { ...byId(id), body })),
  remove: (id: string, version: number) =>
    unwrap(
      api.DELETE('/api/v1/tasks/{id}', { ...byId(id), body: { version } }),
    ),
  start: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/tasks/{id}/start', { ...byId(id), body: { version } }),
    ),
  submit: (id: string, body: SubmitTaskDto) =>
    unwrap(api.POST('/api/v1/tasks/{id}/submit', { ...byId(id), body })),
  /** Постановщик сдаёт за исполнителя без учётной записи (В5) */
  submitOnBehalf: (id: string, body: SubmitOnBehalfDto) =>
    unwrap(
      api.POST('/api/v1/tasks/{id}/submit-on-behalf', { ...byId(id), body }),
    ),
  rework: (id: string, version: number, comment: string) =>
    unwrap(
      api.POST('/api/v1/tasks/{id}/rework', {
        ...byId(id),
        body: { version, comment },
      }),
    ),
  accept: (id: string, version: number, comment: string | null) =>
    unwrap(
      api.POST('/api/v1/tasks/{id}/accept', {
        ...byId(id),
        body: { version, comment },
      }),
    ),
  cancel: (id: string, version: number, reason: string) =>
    unwrap(
      api.POST('/api/v1/tasks/{id}/cancel', {
        ...byId(id),
        body: { version, reason },
      }),
    ),
  /** Взять задачу себе вместо постановщика, который выбыл. */
  takeOver: (id: string, version: number, assignerUserId: string) =>
    unwrap(
      api.POST('/api/v1/tasks/{id}/reassign-assigner', {
        ...byId(id),
        body: { version, assignerUserId },
      }),
    ),
  reassign: (id: string, body: ReassignTaskDto) =>
    unwrap(
      api.POST('/api/v1/tasks/{id}/reassign-assignee', { ...byId(id), body }),
    ),
  submissions: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/tasks/{id}/submissions', { ...byId(id), signal })),
  timeline: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/tasks/{id}/timeline', { ...byId(id), signal })),
  comments: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/tasks/{id}/comments', { ...byId(id), signal })),
  comment: (id: string, body: string) =>
    unwrap(
      api.POST('/api/v1/tasks/{id}/comments', { ...byId(id), body: { body } }),
    ),
  upload: (id: string, body: UploadTaskFileDto) =>
    unwrap(api.POST('/api/v1/tasks/{id}/files', { ...byId(id), body })),
  download: (id: string, fileId: string) =>
    unwrap(
      api.GET('/api/v1/tasks/{id}/files/{fileId}', {
        params: { path: { id, fileId } },
      }),
    ),
};
