import { queryOptions } from '@tanstack/react-query';
import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  AssignmentDto,
  EndAssignmentDto,
  PayPercentDto,
  PaymentTermChoiceDto,
  ReplaceAssignmentDto,
  TransferAssignmentDto,
  TeamAssignmentResponse,
  TeamCandidateResponse,
} from '../../shared/api/schema';
import { roles as adwaveRoles } from '../finance/adwave/model';
import { PROJECTS_KEY } from './api';

export type TeamRow = TeamAssignmentResponse;
export type Candidate = TeamCandidateResponse;

const byId = (id: string) => ({ params: { path: { id } } });

/** Назначение действует, пока не закрыто причиной. */
export const isOpen = (row: Pick<TeamRow, 'endReason'>) =>
  row.endReason === null;

/**
 * Состав проекта, подбор и объёмы (ТЗ проектов §4–5). Опер. директор работает
 * обычными маршрутами, тимлид Adwave — `target`-маршрутами для своих таргетологов.
 */
export const teamApi = {
  /**
   * Вся команда проекта с историей: участников немного, страницы склеиваются. Готовность к
   * расчёту — за выбранный период, без него — за последний.
   */
  all: (projectId: string, signal?: AbortSignal, periodId?: string) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/projects/{id}/assignments', {
          params: {
            path: { id: projectId },
            query: { ...page, ...(periodId && { periodId }) },
          },
          signal,
        }),
      ),
    ),
  candidates: (
    projectId: string,
    projectRoleId: string,
    target: boolean,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET(
        target
          ? '/api/v1/projects/{id}/target-candidates'
          : '/api/v1/projects/{id}/candidates',
        {
          params: {
            path: { id: projectId },
            query: { projectRoleId, ...page },
          },
          signal,
        },
      ),
    ),
  /** version — проекта */
  assign: (projectId: string, target: boolean, body: AssignmentDto) =>
    unwrap(
      api.POST(
        target
          ? '/api/v1/projects/{id}/target-assignments'
          : '/api/v1/projects/{id}/assignments',
        { ...byId(projectId), body },
      ),
    ),
  /** version — назначения */
  replace: (id: string, target: boolean, body: ReplaceAssignmentDto) =>
    unwrap(
      api.POST(
        target
          ? '/api/v1/project-assignments/{id}/replace-target'
          : '/api/v1/project-assignments/{id}/replace',
        { ...byId(id), body },
      ),
    ),
  /** Передача AdWave одной операцией; повтор с тем же ключом не создаёт записей */
  transfer: (id: string, target: boolean, body: TransferAssignmentDto) =>
    unwrap(
      api.POST(
        target
          ? '/api/v1/project-assignments/{id}/transfer-target'
          : '/api/v1/project-assignments/{id}/transfer',
        { ...byId(id), body },
      ),
    ),
  end: (id: string, target: boolean, body: EndAssignmentDto) =>
    unwrap(
      api.POST(
        target
          ? '/api/v1/project-assignments/{id}/end-target'
          : '/api/v1/project-assignments/{id}/end',
        { ...byId(id), body },
      ),
    ),
  paymentTerm: (id: string, body: PaymentTermChoiceDto) =>
    unwrap(
      api.PUT('/api/v1/project-assignments/{id}/payment-term', {
        ...byId(id),
        body,
      }),
    ),
  /** Решения по проценту: все периоды участия, новые первыми */
  payPercents: (id: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/project-assignments/{id}/pay-percents', {
        params: { path: { id }, query: page },
        signal,
      }),
    ),
  /** version — назначения */
  choosePercent: (id: string, body: PayPercentDto) =>
    unwrap(
      api.PUT('/api/v1/project-assignments/{id}/pay-percent', {
        ...byId(id),
        body,
      }),
    ),
  scopeItems: (projectId: string, signal?: AbortSignal, periodId?: string) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/projects/{id}/scope-items', {
          params: {
            path: { id: projectId },
            query: { ...page, ...(periodId && { periodId }) },
          },
          signal,
        }),
      ),
    ),
  /** version — проекта; объём — строкой */
  allocate: (
    projectId: string,
    target: boolean,
    body: {
      version: number;
      scopeItemId: string;
      assignmentId: string;
      plannedVolume: string | null;
    },
  ) =>
    unwrap(
      api.PUT(
        target
          ? '/api/v1/projects/{id}/target-scope-assignments'
          : '/api/v1/projects/{id}/scope-assignments',
        { ...byId(projectId), body },
      ),
    ),
};

export const teamKey = (projectId: string) =>
  [...PROJECTS_KEY, projectId, 'team'] as const;
export const scopeKey = (projectId: string) =>
  [...PROJECTS_KEY, projectId, 'scope'] as const;

/** Роли в проекте (справочник). */
export const projectRolesQuery = queryOptions({
  queryKey: ['references', 'project-roles'],
  queryFn: ({ signal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/references/project-roles', {
          params: { query: { ...page, status: 'active' } },
          signal,
        }),
      ),
    ),
  staleTime: 5 * 60_000,
});

/** Роли, которым платит AdWave: других в его проект сервер не примет. */
const ADWAVE_ROLES = new Set(Object.keys(adwaveRoles));
export const ADWAVE_ROLES_HINT =
  'В проектах AdWave — только таргетолог, тимлид и копирайтер.';
export const projectRolesFor = <T extends { code: string }>(
  roles: readonly T[],
  adwavePay: boolean,
) => roles.filter(({ code }) => !adwavePay || ADWAVE_ROLES.has(code));

/** Подбор по сделкам до подписания (1.8). */
export const preliminaryApi = {
  list: (page: PageRequest, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/preliminary-teams', { params: { query: page }, signal }),
    ),
  candidates: (dealId: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/deals/{id}/assignments', {
          params: { path: { id: dealId }, query: page },
          signal,
        }),
      ),
    ),
  /** version — сделки */
  add: (dealId: string, body: AssignmentDto) =>
    unwrap(
      api.POST('/api/v1/deals/{id}/assignments', { ...byId(dealId), body }),
    ),
  end: (id: string, body: EndAssignmentDto) =>
    unwrap(
      api.POST('/api/v1/preliminary-assignments/{id}/end', {
        ...byId(id),
        body,
      }),
    ),
};
