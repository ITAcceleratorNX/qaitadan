import { queryOptions } from '@tanstack/react-query';
import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  ConfirmTeamDto,
  CreateProjectDto,
  ProjectResponse,
  ProjectStatusDto,
  UpdateProjectDto,
} from '../../shared/api/schema';

export type Project = ProjectResponse;
export type ProjectStatus = ProjectStatusDto['status'];
export type ProjectFilter = {
  q?: string;
  directionId?: string;
  status?: ProjectStatus;
  responsibleUserId?: string;
};

/** Ключ кэша раздела: после любого действия с проектом списки и карточка загружаются заново. */
export const PROJECTS_KEY = ['projects'] as const;
export const projectKey = (id: string) =>
  [...PROJECTS_KEY, 'card', id] as const;

const byId = (id: string) => ({ params: { path: { id } } });

export const projectsApi = {
  list: (filter: ProjectFilter, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/projects', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  get: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/projects/{id}', { ...byId(id), signal })),
  /** Ответственные видимых проектов: варианты фильтра реестра */
  responsibles: (signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/project-responsibles', { signal })),
  update: (id: string, body: UpdateProjectDto) =>
    unwrap(api.PATCH('/api/v1/projects/{id}', { ...byId(id), body })),
  status: (id: string, version: number, status: ProjectStatus) =>
    unwrap(
      api.POST('/api/v1/projects/{id}/status', {
        ...byId(id),
        body: { version, status },
      }),
    ),
  complexity: (
    id: string,
    version: number,
    complexityLevelId: string | null,
    comment: string | null,
  ) =>
    unwrap(
      api.PUT('/api/v1/projects/{id}/complexity', {
        ...byId(id),
        body: { version, complexityLevelId, comment },
      }),
    ),
  confirmTeam: (id: string, body: ConfirmTeamDto) =>
    unwrap(
      api.POST('/api/v1/projects/{id}/team/confirm', { ...byId(id), body }),
    ),
  handover: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/projects/{id}/handover', {
        ...byId(id),
        body: { version },
      }),
    ),
  history: (id: string, after?: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/projects/{id}/history', {
        params: { path: { id }, query: after ? { after } : {} },
        signal,
      }),
    ),
  responsibleCandidates: (id: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/projects/{id}/responsible-candidates', {
        ...byId(id),
        signal,
      }),
    ),
  launches: (page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/project-launches', { params: { query: page }, signal }),
    ),
  /** Повтор запуска после исправления данных договора или с ручным периодом. */
  launch: (dealId: string, body: CreateProjectDto) =>
    unwrap(api.POST('/api/v1/deals/{id}/project', { ...byId(dealId), body })),
};

/** Шкала сложности направления проекта. */
export const complexityLevelsQuery = (directionId: string) =>
  queryOptions({
    queryKey: ['references', 'complexity-levels', directionId],
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          api.GET('/api/v1/references/directions/{id}/complexity-levels', {
            ...byId(directionId),
            signal,
          }),
        )
      ).items,
    staleTime: 5 * 60_000,
  });
