import type { SchemeDto, SchemeResponse } from '../../../shared/api/schema';
import { api, unwrap } from '../../../shared/api/client';
import { movePoint } from '../../../shared/lib/decimal';
import { formatDate, formatMoney, today } from '../../../shared/lib/format';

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
  RENEWAL_LEFT: 'Пролонгация, если клиент ушёл не по нашей вине',
  TEMP_RENEWAL: 'Пролонгация временного проекта',
  QUALITY_MAX: 'Максимум за качество',
  QUALITY_LEFT: 'Бонус за качество, если клиент ушёл не по нашей вине',
  THIRD_PERIOD: 'Каждый третий период клиента',
  KPI_PERCENT: 'Доля от выделенной суммы KPI',
};
/** Компоненты проектной части в порядке формы (как PROJECT_COMPONENTS backend) */
export const PROJECT_CODES = [
  'FIXED',
  'TIKTOK',
  'RENEWAL',
  'RENEWAL_LEFT',
  'TEMP_RENEWAL',
  'QUALITY_MAX',
  'QUALITY_LEFT',
  'THIRD_PERIOD',
  'KPI_PERCENT',
] as const;
/** Код компонента копирайтера: индивидуальный процент от суммы проекта */
export const COPYWRITER_PERCENT = 'PROJECT_PERCENT';
labels[COPYWRITER_PERCENT] = 'Процент от суммы проекта';
/** Процент в процентах, остальное — сумма в тенге */
export const unitOf = (code: string) =>
  code === 'KPI_PERCENT' || code === COPYWRITER_PERCENT ? 'percent' : 'amount';
/** Форматы ТЗ: сумма до двух знаков, процент от 0 до 100 до четырёх знаков */
export const MONEY = '[0-9]{1,12}([.][0-9]{1,2})?';
export const PERCENT = '(?:[0-9]{1,2}([.][0-9]{1,4})?|100([.]0{1,4})?)';
export const grades = { JUNIOR: 'Junior', MIDDLE: 'Middle', SENIOR: 'Senior' };

/** Сумма «30 000 ₸», процент «5 %»: без лишних нулей, без перевода в float. */
export function amountText(v: {
  amount?: string | null;
  percent?: string | null;
}) {
  if (v.percent != null) return `${movePoint(v.percent, 0)} %`;
  return v.amount != null ? formatMoney(v.amount) : '';
}
/** «Таргетолог · Middle · с 01.12.2026» */
export function schemeTitle(row: {
  roleCode: keyof typeof roles;
  grade?: keyof typeof grades | null;
  validFrom: string;
}) {
  return [
    roles[row.roleCode],
    row.grade ? grades[row.grade] : null,
    `с ${formatDate(row.validFrom)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}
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
        : PROJECT_CODES.map((code) => ({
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
    bonusStep,
  } = row;
  return {
    name,
    roleCode,
    grade,
    bonusStep,
    components,
    tiers,
    validFrom: newVersion ? today() : validFrom,
    sourceId: newVersion ? row.id : sourceId,
    reason: newVersion ? '' : reason,
  };
}
