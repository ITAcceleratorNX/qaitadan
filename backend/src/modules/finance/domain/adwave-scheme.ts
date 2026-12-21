import { DomainError } from '../../../platform/errors/domain-error';

export const ADWAVE_ROLES = [
  'TARGETOLOGIST',
  'TEAM_LEAD',
  'COPYWRITER',
] as const;
export const ADWAVE_GRADES = ['JUNIOR', 'MIDDLE', 'SENIOR'] as const;
export const ADWAVE_STATES = [
  'SET',
  'NOT_APPLICABLE',
  'NEEDS_CLARIFICATION',
] as const;
/**
 * Компоненты проектной части. RENEWAL_LEFT и QUALITY_LEFT — суммы, если клиент ушёл не по
 * нашей вине (в учёте AdWave — отдельные значения, обычно половина основных); коэффициент
 * качества к QUALITY_LEFT не применяется. Как их считать, решает расчёт 2.2.
 */
export const PROJECT_COMPONENTS = [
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
/** Компоненты в порядке формы, а не по алфавиту кода; неизвестные — в конце. */
export function inComponentOrder<T extends { code: string }>(
  rows: readonly T[],
) {
  const rank = (code: string) => {
    const index = (PROJECT_COMPONENTS as readonly string[]).indexOf(code);
    return index < 0 ? PROJECT_COMPONENTS.length : index;
  };
  return [...rows].sort((a, b) => rank(a.code) - rank(b.code));
}
export type AdwaveRole = (typeof ADWAVE_ROLES)[number];
export type AdwaveGrade = (typeof ADWAVE_GRADES)[number];

interface Values {
  amount?: string | null;
  percent?: string | null;
}
export interface Component extends Values {
  code: string;
  state: (typeof ADWAVE_STATES)[number];
  serviceId?: string | null;
}
export interface Tier extends Values {
  lower: number;
  upper?: number | null;
}
export interface SchemeContent {
  roleCode: AdwaveRole;
  grade?: AdwaveGrade | null;
  components: Component[];
  tiers: Tier[];
}
export function invalid(field: string): never {
  throw new DomainError('ADWAVE_SCHEME_INVALID', { field });
}

export function checkValue(row: Values, unit: keyof Values, field: string) {
  if (row[unit === 'amount' ? 'percent' : 'amount'] != null) invalid(field);
  const value = row[unit];
  if (typeof value !== 'string') invalid(field);
  const valid =
    unit === 'amount'
      ? /^\d{1,12}(\.\d{1,2})?$/.test(value)
      : /^(?:\d{1,2}(?:\.\d{1,4})?|100(?:\.0{1,4})?)$/.test(value);
  if (!valid) invalid(field);
}

function checkTiers({ roleCode, tiers }: SchemeContent, publish: boolean) {
  const quality = roleCode === 'TARGETOLOGIST';
  if (roleCode === 'COPYWRITER') {
    if (tiers.length) invalid('tiers');
    return;
  }
  let expected: number | null = quality ? 0 : 1;
  for (const [index, tier] of tiers.entries()) {
    const field = `tiers.${String(index)}`;
    if (publish || tier.amount != null || tier.percent != null)
      checkValue(tier, quality ? 'percent' : 'amount', field);
    if (!publish) continue;
    if (
      tier.lower !== expected ||
      (tier.upper != null && tier.upper < tier.lower)
    )
      invalid(field);
    expected = tier.upper == null ? null : tier.upper + 1;
  }
  if (publish && (!tiers.length || expected !== (quality ? 16 : null)))
    invalid('tiers');
}

export function validateScheme(content: SchemeContent, publish = false) {
  const { roleCode, grade, components } = content;
  if ((roleCode === 'TARGETOLOGIST') !== (grade != null)) invalid('grade');
  // Процент копирайтера согласуют с сотрудником индивидуально.
  const required: readonly string[] =
    roleCode === 'COPYWRITER' ? [] : PROJECT_COMPONENTS;
  const seen = new Set<string>();
  for (const row of components) {
    const field = 'components.' + row.code;
    if (!required.includes(row.code) || seen.has(row.code)) invalid(field);
    seen.add(row.code);
    if (row.serviceId && row.code !== 'TIKTOK') invalid(field);
    if (row.state === 'SET') {
      checkValue(row, row.code === 'KPI_PERCENT' ? 'percent' : 'amount', field);
      if (publish && row.code === 'TIKTOK' && !row.serviceId)
        invalid(field + '.serviceId');
    } else if (
      row.amount != null ||
      row.percent != null ||
      (publish && row.state === 'NEEDS_CLARIFICATION')
    )
      invalid(field);
  }
  if (publish && required.some((code) => !seen.has(code)))
    invalid('components');
  checkTiers(content, publish);
}
