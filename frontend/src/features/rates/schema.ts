import { z } from 'zod';
import type {
  CreateRoleRateCardDto,
  CreateRoleRateCardVersionDto,
  RoleRateCardResponse,
} from '../../shared/api/schema';
import { today } from '../../shared/lib/format';
import { requiredText, toDecimal } from '../../shared/lib/schema';
import {
  checkPayRules,
  initialPayRules,
  payRulesBody,
  payRulesShape,
  savedPayRules,
} from './payRules';
import {
  checkMoney,
  checkTiers,
  emptyTier,
  SECONDS,
  tierSchema,
  type Issue,
  type UnitRule,
} from './tiers';

export type { TierForm, UnitRule } from './tiers';
export { emptyTier } from './tiers';

export type Scheme = CreateRoleRateCardDto['scheme'];
const SCHEMES = [
  'FIXED',
  'PER_PROJECT',
  'FIXED_PLUS_PER_PROJECT',
  'PER_UNIT',
  'MANUAL',
  'COMMISSION',
] as const satisfies readonly Scheme[];

/** Какие суммы есть у схемы — как проверяет backend (BASE_RATE_FIELDS_INVALID). */
export const SCHEME_FIELDS: Record<
  Scheme,
  { salary: boolean; projectRate: boolean; plan: boolean; tiers: boolean }
> = {
  FIXED: { salary: true, projectRate: false, plan: false, tiers: false },
  PER_PROJECT: { salary: false, projectRate: true, plan: false, tiers: false },
  FIXED_PLUS_PER_PROJECT: {
    salary: true,
    projectRate: true,
    plan: true,
    tiers: false,
  },
  PER_UNIT: { salary: false, projectRate: false, plan: false, tiers: true },
  MANUAL: { salary: false, projectRate: false, plan: false, tiers: false },
  COMMISSION: { salary: false, projectRate: false, plan: false, tiers: false },
};

const versionShape = {
  ...payRulesShape,
  scheme: z.enum(SCHEMES),
  baseSalary: z.string(),
  ratePerProject: z.string(),
  plannedProjectsPerPerson: z.string(),
  workUnitId: z.string(),
  tierBasis: z.enum(['VOLUME', 'ITEM_DURATION']),
  tiers: z.array(tierSchema),
  validFrom: z.string().min(1, 'Укажите дату'),
  reason: requiredText(1000),
};

const createShape = {
  ...versionShape,
  specializationId: z.string().min(1, 'Выберите специализацию'),
  directionId: z.string(),
};

export type RateVersionForm = z.infer<z.ZodObject<typeof versionShape>>;
export type RateForm = z.infer<z.ZodObject<typeof createShape>>;

function checkScheme(
  value: RateVersionForm,
  issue: Issue,
  units: readonly UnitRule[],
) {
  const fields = SCHEME_FIELDS[value.scheme];
  if (fields.salary) checkMoney(value.baseSalary, 'baseSalary', issue);
  if (fields.projectRate)
    checkMoney(value.ratePerProject, 'ratePerProject', issue);
  if (
    fields.plan &&
    !/^[1-9]\d{0,8}$/.test(value.plannedProjectsPerPerson.trim())
  )
    issue(['plannedProjectsPerPerson'], 'Целое число проектов больше нуля');
  if (fields.tiers) {
    if (!value.workUnitId) issue(['workUnitId'], 'Выберите единицу работ');
    checkTiers(
      value.tiers,
      issue,
      value.tierBasis === 'ITEM_DURATION'
        ? SECONDS
        : units.find(({ id }) => id === value.workUnitId),
    );
  }
  checkPayRules(value, issue);
}

const issuer =
  (context: z.RefinementCtx): Issue =>
  (path, message) => {
    context.addIssue({ code: 'custom', path, message });
  };

export const rateSchemaFor = (units: readonly UnitRule[]) =>
  z.object(createShape).superRefine((value, context) => {
    checkScheme(value, issuer(context), units);
  });

/** Новая версия начинается позже текущей: прошлое не переписывается. */
export const versionSchemaFor = (
  card: RoleRateCardResponse,
  units: readonly UnitRule[],
) =>
  z.object(versionShape).superRefine((value, context) => {
    checkScheme(value, issuer(context), units);
    if (value.validFrom && value.validFrom <= card.validFrom)
      issuer(context)(['validFrom'], 'Новая версия начинается позже текущей');
  });

export function rateValues(directionId: string | undefined): RateForm {
  return {
    ...initialPayRules(),
    specializationId: '',
    directionId: directionId ?? '',
    scheme: 'FIXED',
    baseSalary: '',
    ratePerProject: '',
    plannedProjectsPerPerson: '',
    workUnitId: '',
    tierBasis: 'VOLUME',
    tiers: [emptyTier()],
    validFrom: today(),
    reason: '',
  };
}

/** Новая версия начинается с текущих значений; основание — заново. */
export function versionValues(card: RoleRateCardResponse): RateVersionForm {
  return {
    ...savedPayRules(card),
    scheme: card.scheme,
    baseSalary: card.baseSalary ?? '',
    ratePerProject: card.ratePerProject ?? '',
    plannedProjectsPerPerson: card.plannedProjectsPerPerson ?? '',
    workUnitId: card.workUnit?.id ?? '',
    tierBasis: card.tierBasis,
    tiers: card.tiers.length
      ? card.tiers.map((tier) => ({
          fromVolume: tier.fromVolume,
          toVolume: tier.toVolume ?? '',
          fromInclusive: tier.fromInclusive,
          toInclusive: tier.toInclusive,
          rate: tier.rate,
        }))
      : [emptyTier()],
    validFrom: today() > card.validFrom ? today() : '',
    reason: '',
  };
}

/** Поля чужих схем не отправляются: backend их отклонит. */
export function versionBody(
  values: RateVersionForm,
): CreateRoleRateCardVersionDto {
  const fields = SCHEME_FIELDS[values.scheme];
  const plan = values.plannedProjectsPerPerson.trim();
  return {
    ...payRulesBody(values),
    scheme: values.scheme,
    baseSalary: fields.salary ? toDecimal(values.baseSalary.trim()) : null,
    ratePerProject: fields.projectRate
      ? toDecimal(values.ratePerProject.trim())
      : null,
    plannedProjectsPerPerson: fields.plan ? Number.parseInt(plan, 10) : null,
    workUnitId: fields.tiers ? values.workUnitId : null,
    tierBasis: fields.tiers ? values.tierBasis : 'VOLUME',
    tiers: fields.tiers
      ? values.tiers.map((tier) => ({
          fromVolume: toDecimal(tier.fromVolume.trim()),
          toVolume: tier.toVolume.trim()
            ? toDecimal(tier.toVolume.trim())
            : null,
          fromInclusive: tier.fromInclusive,
          toInclusive: tier.toVolume.trim() ? tier.toInclusive : false,
          rate: toDecimal(tier.rate.trim()),
        }))
      : [],
    validFrom: values.validFrom,
    reason: values.reason.trim(),
  };
}

export function rateBody(values: RateForm): CreateRoleRateCardDto {
  return {
    ...versionBody(values),
    specializationId: values.specializationId,
    directionId: values.directionId || null,
  };
}
