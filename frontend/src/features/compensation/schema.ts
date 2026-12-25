import { z } from 'zod';
import type {
  PaymentTermDto,
  PaymentTermResponse,
} from '../../shared/api/schema';
import { today } from '../../shared/lib/format';
import {
  decimalOrNull,
  orNull,
  requiredText,
  toDecimal,
} from '../../shared/lib/schema';
import {
  checkPayRules,
  initialPayRules,
  payRulesBody,
  payRulesShape,
  savedPayRules,
} from '../rates/payRules';
import {
  checkMoney,
  checkTiers,
  emptyTier,
  SECONDS,
  tierSchema,
  type Issue,
  type TierForm,
  type UnitRule,
} from '../rates/tiers';

export type Scheme = PaymentTermDto['scheme'];
const SCHEMES = [
  'FIXED',
  'PER_PROJECT',
  'FIXED_PLUS_PER_PROJECT',
  'PER_UNIT',
  'MANUAL',
  'COMMISSION',
] as const satisfies readonly Scheme[];

/**
 * Поля схемы — как проверяет backend (PAYMENT_TERMS_FIELDS_INVALID). Оклад один
 * на сотрудника, поэтому у окладных схем нет области; у переменных она есть.
 * У ручной ставки сумма справочная и необязательная.
 */
export const TERM_FIELDS: Record<
  Scheme,
  {
    fixed: 'required' | 'reference' | false;
    project: boolean;
    plan: boolean;
    unit: boolean;
    scope: boolean;
  }
> = {
  FIXED: {
    fixed: 'required',
    project: false,
    plan: true,
    unit: false,
    scope: false,
  },
  PER_PROJECT: {
    fixed: false,
    project: true,
    plan: false,
    unit: false,
    scope: true,
  },
  FIXED_PLUS_PER_PROJECT: {
    fixed: 'required',
    project: true,
    plan: true,
    unit: false,
    scope: false,
  },
  PER_UNIT: {
    fixed: false,
    project: false,
    plan: false,
    unit: true,
    scope: true,
  },
  MANUAL: {
    fixed: 'reference',
    project: false,
    plan: false,
    unit: false,
    scope: true,
  },
  COMMISSION: {
    fixed: false,
    project: false,
    plan: false,
    unit: false,
    scope: true,
  },
};

/** Окладные схемы — один компонент: их версии сменяют друг друга. */
export const isSalary = (scheme: string) =>
  scheme === 'FIXED' || scheme === 'FIXED_PLUS_PER_PROJECT';

const valuesShape = {
  ...payRulesShape,
  scheme: z.enum(SCHEMES),
  fixedAmount: z.string(),
  perProjectAmount: z.string(),
  plannedProjectsPerPerson: z.string(),
  /** Сдельная: одна ставка за единицу или интервалы */
  unitMode: z.enum(['RATE', 'TIERS']),
  unitRate: z.string(),
  workUnitId: z.string(),
  /** Интервалы по объёму или по длительности каждого ролика */
  tierBasis: z.enum(['VOLUME', 'ITEM_DURATION']),
  /** Единица диапазона; пусто — единица работы */
  tierUnitId: z.string(),
  tiers: z.array(tierSchema),
  comment: z.string().max(500, 'Не длиннее 500 символов'),
  reason: requiredText(1000),
  validFrom: z.string(),
};

const createShape = {
  ...valuesShape,
  specializationId: z.string(),
  directionId: z.string(),
  baseRateCardId: z.string(),
};

export type TermValuesForm = z.infer<z.ZodObject<typeof valuesShape>>;
export type TermForm = z.infer<z.ZodObject<typeof createShape>>;

function checkTerm(value: TermValuesForm, issue: Issue, units: UnitRule[]) {
  const fields = TERM_FIELDS[value.scheme];
  if (fields.fixed === 'required')
    checkMoney(value.fixedAmount, 'fixedAmount', issue);
  if (fields.fixed === 'reference' && value.fixedAmount.trim())
    checkMoney(value.fixedAmount, 'fixedAmount', issue);
  if (fields.project)
    checkMoney(value.perProjectAmount, 'perProjectAmount', issue);
  const plan = value.plannedProjectsPerPerson.trim();
  if (fields.plan && plan && !/^[1-9]\d{0,8}$/.test(plan))
    issue(['plannedProjectsPerPerson'], 'Целое число проектов больше нуля');
  if (fields.unit) {
    if (!value.workUnitId) issue(['workUnitId'], 'Выберите единицу работы');
    if (value.unitMode === 'RATE')
      checkMoney(value.unitRate, 'unitRate', issue);
    else
      checkTiers(
        value.tiers,
        issue,
        value.tierBasis === 'ITEM_DURATION'
          ? SECONDS
          : units.find(
              ({ id }) => id === (value.tierUnitId || value.workUnitId),
            ),
      );
  }
  checkPayRules(value, issue);
  if (value.scheme === 'MANUAL' && !value.comment.trim())
    issue(['comment'], 'Опишите, как согласуется ставка');
}

const issuer =
  (context: z.RefinementCtx): Issue =>
  (path, message) => {
    context.addIssue({ code: 'custom', path, message });
  };

export const termSchemaFor = (units: UnitRule[]) =>
  z.object(createShape).superRefine((value, context) => {
    const issue = issuer(context);
    checkTerm(value, issue, units);
    if (!value.validFrom) issue(['validFrom'], 'Укажите дату');
  });

/**
 * Новая версия начинается позже текущей; исправление дату не выбирает —
 * backend ставит текущий день.
 */
export const versionSchemaFor = (
  term: PaymentTermResponse,
  mode: 'version' | 'correct',
  units: UnitRule[],
) =>
  z.object(valuesShape).superRefine((value, context) => {
    const issue = issuer(context);
    checkTerm(value, issue, units);
    if (mode === 'version' && !value.validFrom)
      issue(['validFrom'], 'Укажите дату');
    else if (mode === 'version' && value.validFrom <= term.validFrom)
      issue(['validFrom'], 'Новая версия начинается позже текущей');
  });

type SavedTier = Omit<TierForm, 'toVolume'> & { toVolume: string | null };

export const tiersOf = (tiers: readonly SavedTier[]): TierForm[] =>
  tiers.map((tier) => ({
    fromVolume: tier.fromVolume,
    toVolume: tier.toVolume ?? '',
    fromInclusive: tier.fromInclusive,
    toInclusive: tier.toInclusive,
    rate: tier.rate,
  }));

export function termValues(directionId?: string): TermForm {
  return {
    ...initialPayRules(),
    scheme: 'FIXED',
    specializationId: '',
    directionId: directionId ?? '',
    baseRateCardId: '',
    fixedAmount: '',
    perProjectAmount: '',
    plannedProjectsPerPerson: '',
    unitMode: 'RATE',
    unitRate: '',
    workUnitId: '',
    tierBasis: 'VOLUME',
    tierUnitId: '',
    tiers: [emptyTier()],
    comment: '',
    reason: '',
    validFrom: today(),
  };
}

/** Новая версия или исправление начинаются с текущих значений; основание — заново. */
export function versionValues(
  term: PaymentTermResponse,
  mode: 'version' | 'correct',
): TermValuesForm {
  return {
    ...savedPayRules(term),
    scheme: term.scheme,
    fixedAmount: term.fixedAmount ?? '',
    perProjectAmount: term.perProjectAmount ?? '',
    plannedProjectsPerPerson:
      term.plannedProjectsPerPerson === null
        ? ''
        : String(term.plannedProjectsPerPerson),
    unitMode: term.tiers.length ? 'TIERS' : 'RATE',
    unitRate: term.unitRate ?? '',
    workUnitId: term.workUnit?.id ?? '',
    tierBasis: term.tierBasis,
    tierUnitId: term.tierUnit?.id ?? '',
    tiers: term.tiers.length ? tiersOf(term.tiers) : [emptyTier()],
    comment: term.comment ?? '',
    reason: '',
    validFrom:
      mode === 'correct' ? '' : today() > term.validFrom ? today() : '',
  };
}

const amount = (value: string) => toDecimal(value.trim());

/** Только поля выбранной схемы: поля чужой уходят как null, иначе backend откажет. */
export function termBody(
  values: TermValuesForm,
  currency: string,
): Omit<PaymentTermDto, 'specializationId' | 'directionId'> {
  const fields = TERM_FIELDS[values.scheme];
  const tiers = fields.unit && values.unitMode === 'TIERS';
  const plan = values.plannedProjectsPerPerson.trim();
  return {
    ...payRulesBody(values),
    scheme: values.scheme,
    fixedAmount: fields.fixed ? decimalOrNull(values.fixedAmount) : null,
    perProjectAmount: fields.project ? amount(values.perProjectAmount) : null,
    plannedProjectsPerPerson:
      fields.plan && plan && decimalOrNull(values.fixedAmount)
        ? Number.parseInt(plan, 10)
        : null,
    unitRate: fields.unit && !tiers ? amount(values.unitRate) : null,
    workUnitId: fields.unit ? values.workUnitId : null,
    tierBasis: tiers ? values.tierBasis : 'VOLUME',
    tierUnitId:
      tiers && values.tierBasis === 'VOLUME' ? orNull(values.tierUnitId) : null,
    ...(tiers
      ? {
          tiers: values.tiers.map((tier) => ({
            fromVolume: amount(tier.fromVolume),
            toVolume: tier.toVolume.trim() ? amount(tier.toVolume) : null,
            fromInclusive: tier.fromInclusive,
            toInclusive: tier.toVolume.trim() ? tier.toInclusive : false,
            rate: amount(tier.rate),
          })),
        }
      : {}),
    currency,
    comment: orNull(values.comment),
    reason: values.reason.trim(),
  };
}
