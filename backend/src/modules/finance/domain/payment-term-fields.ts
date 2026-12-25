import Decimal from 'decimal.js';
import { DomainError } from '../../../platform/errors/domain-error';
import type { EnumCode } from '../../directory';

type Scheme = EnumCode<'paymentScheme'>;
type Need = 'required' | 'optional' | 'empty';

export interface TierBounds {
  readonly fromVolume: string;
  readonly toVolume?: string | null;
  readonly toInclusive: boolean;
}

/** Суммы и единица условий — то, что зависит от схемы. */
export interface SchemeFields {
  readonly scheme: Scheme;
  readonly fixedAmount?: string | null;
  readonly perProjectAmount?: string | null;
  readonly unitRate?: string | null;
  readonly workUnitId?: string | null;
  readonly tierUnitId?: string | null;
  readonly tierBasis?: EnumCode<'paymentTierBasis'>;
  readonly plannedProjectsPerPerson?: number | null;
  readonly comment?: string | null;
}

/** То же проверяет база: ck_payment_terms_scheme_fields. */
const FIELDS: Record<
  Scheme,
  { fixed: Need; project: Need; unit: boolean; plan: boolean }
> = {
  FIXED: { fixed: 'required', project: 'empty', unit: false, plan: true },
  PER_PROJECT: {
    fixed: 'empty',
    project: 'required',
    unit: false,
    plan: false,
  },
  FIXED_PLUS_PER_PROJECT: {
    fixed: 'required',
    project: 'required',
    unit: false,
    plan: true,
  },
  PER_UNIT: { fixed: 'empty', project: 'empty', unit: true, plan: false },
  MANUAL: { fixed: 'optional', project: 'empty', unit: false, plan: false },
  COMMISSION: { fixed: 'empty', project: 'empty', unit: false, plan: false },
};

const fits = (need: Need, value: unknown) =>
  need === 'optional' || (need === 'required') === (value != null);
const WHOLE = /^\d+(\.0+)?$/;

function tiersFit(fields: SchemeFields, tiers: readonly TierBounds[]) {
  const byDuration = fields.tierBasis === 'ITEM_DURATION';
  // Единица диапазона есть только у диапазонов по объёму; длительность — целые секунды
  if (fields.tierUnitId != null && (!tiers.length || byDuration)) return false;
  if (byDuration && !tiers.length) return false;
  return tiers.every(
    ({ fromVolume, toVolume, toInclusive }) =>
      (toVolume == null
        ? !toInclusive
        : new Decimal(fromVolume).lt(toVolume)) &&
      (!byDuration ||
        (WHOLE.test(fromVolume) && (toVolume == null || WHOLE.test(toVolume)))),
  );
}

/** Заполнены ровно поля своей схемы; иначе — PAYMENT_TERMS_FIELDS_INVALID. */
export function assertSchemeFields(
  fields: SchemeFields,
  tiers: readonly TierBounds[],
) {
  const need = FIELDS[fields.scheme];
  const plan = fields.plannedProjectsPerPerson;
  const valid =
    fits(need.fixed, fields.fixedAmount) &&
    fits(need.project, fields.perProjectAmount) &&
    need.unit === (fields.workUnitId != null) &&
    // У сдельной ставки либо одна цена, либо диапазоны
    (need.unit
      ? (fields.unitRate != null) !== tiers.length > 0
      : fields.unitRate == null && !tiers.length) &&
    (plan == null || (need.plan && plan > 0)) &&
    (fields.scheme !== 'MANUAL' || Boolean(fields.comment?.trim())) &&
    tiersFit(fields, tiers);
  if (!valid) throw new DomainError('PAYMENT_TERMS_FIELDS_INVALID');
}
