import type { SchemeDto, SchemeResponse } from '../../../shared/api/schema';
import { api, unwrap } from '../../../shared/api/client';
import { today } from '../../../shared/lib/format';

export const roles = {
  TARGETOLOGIST: 'Таргетолог',
  TEAM_LEAD: 'Тимлид',
  COPYWRITER: 'Копирайтер',
};
export const statuses = {
  DRAFT: 'Черновик',
  PUBLISHED: 'Опубликована',
  ARCHIVED: 'В архиве',
};
export const labels: Record<string, string> = {
  FIXED: 'Фиксированная часть',
  TIKTOK: 'Доплата за TikTok',
  RENEWAL: 'Пролонгация',
  TEMP_RENEWAL: 'Пролонгация временного проекта',
  QUALITY_MAX: 'Максимум за качество',
  THIRD_PERIOD: 'Каждый третий период клиента',
  KPI_PERCENT: 'Доля от выделенной суммы KPI',
};
export const states = {
  SET: 'Задан',
  NOT_APPLICABLE: 'Не применяется',
  NEEDS_CLARIFICATION: 'Требует уточнения',
};
export function blank(roleCode: SchemeDto['roleCode']): SchemeDto {
  return {
    roleCode,
    name: '',
    grade: roleCode === 'TARGETOLOGIST' ? 'MIDDLE' : null,
    validFrom: today(),
    reason: '',
    components:
      roleCode === 'COPYWRITER'
        ? []
        : Object.keys(labels).map((code) => ({
            code,
            state: 'NEEDS_CLARIFICATION',
          })),
    tiers: [],
  };
}
export const schemeKey = ['finance', 'adwave-schemes'] as const;
const path = '/api/v1/finance/adwave-schemes';
export type Filters = {
  roleCode?: SchemeDto['roleCode'];
  grade?: NonNullable<SchemeDto['grade']>;
  status?: SchemeResponse['status'];
  date?: string;
};
export const schemes = {
  list: (filter: Filters, page: number, signal?: AbortSignal) =>
    unwrap(
      api.GET(path, {
        params: { query: { ...filter, page, limit: 10 } },
        signal,
      }),
    ),
  save: (body: SchemeDto, row?: SchemeResponse) =>
    row
      ? unwrap(
          api.PUT('/api/v1/finance/adwave-schemes/{id}', {
            params: { path: { id: row.id } },
            body: { ...body, version: row.version },
          }),
        )
      : unwrap(api.POST(path, { body })),
  action: (row: SchemeResponse, reason: string, publish: boolean) =>
    unwrap(
      api.POST(
        publish
          ? '/api/v1/finance/adwave-schemes/{id}/publish'
          : '/api/v1/finance/adwave-schemes/{id}/archive',
        {
          params: { path: { id: row.id } },
          body: { version: row.version, reason },
        },
      ),
    ),
};
export function copyFields(
  row: SchemeResponse,
  newVersion: boolean,
): SchemeDto {
  const {
    name,
    roleCode,
    grade,
    validFrom,
    sourceId,
    reason,
    components,
    tiers,
  } = row;
  return {
    name,
    roleCode,
    grade,
    components,
    tiers,
    validFrom: newVersion ? today() : validFrom,
    sourceId: newVersion ? row.id : sourceId,
    reason: newVersion ? '' : reason,
  };
}
