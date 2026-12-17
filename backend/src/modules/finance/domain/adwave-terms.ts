import { DomainError } from '../../../platform/errors/domain-error';
import {
  type AdwaveGrade,
  type AdwaveRole,
  type Component,
  PROJECT_COMPONENTS,
  checkValue,
} from './adwave-scheme';

/** Индивидуальный процент копирайтера от суммы проекта. Шаблоном не подставляется. */
export const COPYWRITER_PERCENT = 'PROJECT_PERCENT';
const PERCENT_CODES: readonly string[] = ['KPI_PERCENT', COPYWRITER_PERCENT];

export const termCodes = (role: AdwaveRole): readonly string[] =>
  role === 'COPYWRITER' ? [COPYWRITER_PERCENT] : PROJECT_COMPONENTS;

export interface TermContent {
  readonly roleCode: AdwaveRole;
  readonly grade?: AdwaveGrade | null;
  readonly values: readonly Component[];
}

function invalid(field: string): never {
  throw new DomainError('ADWAVE_TERMS_INVALID', { field });
}

/**
 * Согласованные условия сотрудника: каждый компонент роли с одним из трёх состояний.
 * «Требует уточнения» допустимо: назначение получит ставку и перечень пропусков, а не ноль.
 */
export function validateTerms({ roleCode, grade, values }: TermContent) {
  if ((roleCode === 'TARGETOLOGIST') !== (grade != null)) invalid('grade');
  const codes = termCodes(roleCode);
  const seen = new Set<string>();
  for (const row of values) {
    const field = 'values.' + row.code;
    if (!codes.includes(row.code) || seen.has(row.code)) invalid(field);
    seen.add(row.code);
    if (row.serviceId && row.code !== 'TIKTOK') invalid(field + '.serviceId');
    if (row.state === 'SET') {
      try {
        checkValue(
          row,
          PERCENT_CODES.includes(row.code) ? 'percent' : 'amount',
          field,
        );
      } catch {
        invalid(field);
      }
      if (row.code === 'TIKTOK' && !row.serviceId)
        invalid(field + '.serviceId');
    } else if (row.amount != null || row.percent != null) invalid(field);
  }
  const missing = codes.find((code) => !seen.has(code));
  if (missing) invalid('values.' + missing);
}

const same = (a: Component | undefined, b: Component) =>
  !!a &&
  a.state === b.state &&
  normal(a.amount) === normal(b.amount) &&
  normal(a.percent) === normal(b.percent) &&
  (a.serviceId ?? null) === (b.serviceId ?? null);

/** Значения сравниваются как числа без округления: «30000» и «30000.00» — одно и то же. */
function normal(value: string | null | undefined): string | null {
  if (value == null) return null;
  const [whole = '', fraction = ''] = value.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  return (
    (whole.replace(/^0+(?=\d)/, '') || '0') + (trimmed ? '.' + trimmed : '')
  );
}

/** Какие значения изменены вручную относительно шаблона. Без шаблона — все. */
export function overrides(
  values: readonly Component[],
  template: readonly Component[] | null,
): Map<string, boolean> {
  return new Map(
    values.map((row) => [
      row.code,
      template
        ? !same(
            template.find((t) => t.code === row.code),
            row,
          )
        : true,
    ]),
  );
}

/** Компоненты, по которым нет подтверждённого значения: их нельзя заменять нулём. */
export const missingValues = (values: readonly Component[]) =>
  values
    .filter((row) => row.state === 'NEEDS_CLARIFICATION')
    .map((r) => r.code);
