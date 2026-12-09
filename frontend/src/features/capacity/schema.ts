import { z } from 'zod';
import type {
  CapacityNormResponse,
  CreateCapacityNormDto,
  CreateCapacityNormVersionDto,
} from '../../shared/api/schema';
import { compare } from '../../shared/lib/decimal';
import { today } from '../../shared/lib/format';
import {
  decimalOrNull,
  fractionDigits,
  optionalText,
  orNull,
  positiveDecimal,
} from '../../shared/lib/schema';

type Metric = CreateCapacityNormDto['metric'];
type Context = NonNullable<CreateCapacityNormDto['context']>;
type Level = NonNullable<CreateCapacityNormDto['level']>;
type PeriodUnit = NonNullable<CreateCapacityNormDto['periodUnit']>;

const METRICS = [
  'WORK_UNITS',
  'MAX_ACTIVE_PROJECTS',
  'UNITS_PER_MONTH',
] as const satisfies readonly Metric[];
const CONTEXTS = ['EMPLOYEE', 'PROJECT'] as const satisfies readonly Context[];

/** Ориентир — одно число, диапазон — «от и до», или только комментарий. */
export const TARGETS = [
  { value: 'VALUE', label: 'Ориентир' },
  { value: 'RANGE', label: 'Диапазон' },
  { value: 'COMMENT', label: 'Только комментарий' },
] as const;
type Target = (typeof TARGETS)[number]['value'];

/** Объём — как колонка numeric(12,3) на backend. */
const volume = positiveDecimal(9, 3);

const targetShape = {
  target: z.enum(['VALUE', 'RANGE', 'COMMENT']),
  value: z.string(),
  minValue: z.string(),
  maxValue: z.string(),
  comment: optionalText(2000),
  validFrom: z.string().min(1, 'Укажите дату'),
};

export type TargetForm = z.infer<z.ZodObject<typeof targetShape>>;

/** Единица работ: целое количество или до quantityPrecision знаков. */
export type UnitRule = { name: string; quantityPrecision: number };

type Issue = (path: string, message: string) => void;

function checkNumber(
  value: string,
  path: string,
  issue: Issue,
  { integer, unit }: { integer: boolean; unit?: UnitRule },
) {
  const problem = !value.trim()
    ? 'Укажите значение'
    : !volume.safeParse(value).success
      ? 'Больше нуля, до 3 знаков после запятой'
      : integer && fractionDigits(value) > 0
        ? 'Число проектов — целое'
        : null;
  if (problem) {
    issue(path, problem);
    return;
  }
  if (unit && fractionDigits(value) > unit.quantityPrecision)
    issue(
      path,
      unit.quantityPrecision === 0
        ? `«${unit.name}» — только целое количество`
        : `«${unit.name}» — не больше ${unit.quantityPrecision} знаков после запятой`,
    );
}

/** Значение норматива: ориентир, полный диапазон или комментарий (ck_capacity_norms_format). */
export function checkTarget(
  value: TargetForm,
  issue: Issue,
  rules: { integer: boolean; unit?: UnitRule },
) {
  if (value.target === 'VALUE') checkNumber(value.value, 'value', issue, rules);
  if (value.target === 'RANGE') {
    checkNumber(value.minValue, 'minValue', issue, rules);
    checkNumber(value.maxValue, 'maxValue', issue, rules);
    const both = [value.minValue, value.maxValue].map((v) => decimalOrNull(v));
    const [min, max] = both;
    if (
      min &&
      max &&
      volume.safeParse(min).success &&
      volume.safeParse(max).success &&
      compare(min, max) > 0
    )
      issue('maxValue', '«До» не меньше «от»');
  }
  if (value.target === 'COMMENT' && !value.comment.trim())
    issue('comment', 'Без числа нужен комментарий');
}

const issuer =
  (context: z.RefinementCtx): Issue =>
  (path, message) => {
    context.addIssue({ code: 'custom', path: [path], message });
  };

/* Новый норматив */

const normShape = {
  ...targetShape,
  specializationId: z.string().min(1, 'Выберите специализацию'),
  level: z.string(),
  directionId: z.string(),
  context: z.enum(CONTEXTS),
  metric: z.enum(METRICS),
  workUnitId: z.string(),
  periodCount: z.string(),
  periodUnit: z.string(),
};

export type NormForm = z.infer<z.ZodObject<typeof normShape>>;

/** Единицы нужны схеме, чтобы проверить точность объёма. */
export const normSchemaFor = (units: readonly (UnitRule & { id: string })[]) =>
  z.object(normShape).superRefine((value, context) => {
    const issue = issuer(context);
    const unit = units.find(({ id }) => id === value.workUnitId);
    checkTarget(value, issue, {
      integer: value.metric === 'MAX_ACTIVE_PROJECTS',
      unit: value.metric === 'MAX_ACTIVE_PROJECTS' ? undefined : unit,
    });
    const hasNumber = value.target !== 'COMMENT';
    if (
      !value.workUnitId &&
      (value.metric === 'UNITS_PER_MONTH' ||
        (value.metric === 'WORK_UNITS' && hasNumber))
    )
      issue('workUnitId', 'Выберите единицу работ');
    if (value.metric === 'UNITS_PER_MONTH') return;
    const count = value.periodCount.trim();
    if (count && !/^[1-9]\d{0,4}$/.test(count))
      issue('periodCount', 'Целое число больше нуля');
    if (Boolean(count) !== Boolean(value.periodUnit))
      issue(
        count ? 'periodUnit' : 'periodCount',
        'Укажите и число, и единицу периода',
      );
    if (
      value.metric === 'WORK_UNITS' &&
      value.context === 'EMPLOYEE' &&
      hasNumber &&
      !count
    )
      issue('periodCount', 'Объём на сотрудника задаётся за период');
  });

export function normValues(directionId: string | undefined): NormForm {
  return {
    specializationId: '',
    level: '',
    directionId: directionId ?? '',
    context: 'EMPLOYEE',
    metric: 'WORK_UNITS',
    workUnitId: '',
    periodCount: '1',
    periodUnit: 'MONTH',
    target: 'VALUE',
    value: '',
    minValue: '',
    maxValue: '',
    comment: '',
    validFrom: today(),
  };
}

function targetBody(values: TargetForm): CreateCapacityNormVersionDto {
  return {
    value: values.target === 'VALUE' ? decimalOrNull(values.value) : null,
    minValue: values.target === 'RANGE' ? decimalOrNull(values.minValue) : null,
    maxValue: values.target === 'RANGE' ? decimalOrNull(values.maxValue) : null,
    comment: orNull(values.comment),
    validFrom: values.validFrom,
  };
}

export function normBody(values: NormForm): CreateCapacityNormDto {
  const perMonth = values.metric === 'UNITS_PER_MONTH';
  const count = values.periodCount.trim();
  return {
    ...targetBody(values),
    specializationId: values.specializationId,
    level: (orNull(values.level) as Level | null) ?? null,
    directionId: orNull(values.directionId),
    context: values.context,
    metric: values.metric,
    workUnitId:
      values.metric === 'MAX_ACTIVE_PROJECTS'
        ? null
        : orNull(values.workUnitId),
    // «В месяц» backend сам ставит период 1 месяц
    ...(perMonth
      ? {}
      : {
          periodCount: count ? Number.parseInt(count, 10) : null,
          periodUnit: count ? (values.periodUnit as PeriodUnit) : null,
        }),
  };
}

/* Новая версия: меняются только значения и дата */

export const versionSchemaFor = (norm: CapacityNormResponse, unit?: UnitRule) =>
  z.object(targetShape).superRefine((value, context) => {
    checkTarget(value, issuer(context), {
      integer: norm.metric === 'MAX_ACTIVE_PROJECTS',
      unit,
    });
    if (value.validFrom <= norm.validFrom)
      issuer(context)('validFrom', 'Новая версия начинается позже текущей');
  });

const targetOf = (norm: CapacityNormResponse): Target =>
  norm.value !== null ? 'VALUE' : norm.minValue !== null ? 'RANGE' : 'COMMENT';

export function versionValues(norm: CapacityNormResponse): TargetForm {
  return {
    target: targetOf(norm),
    value: norm.value ?? '',
    minValue: norm.minValue ?? '',
    maxValue: norm.maxValue ?? '',
    comment: norm.comment ?? '',
    validFrom: today() > norm.validFrom ? today() : '',
  };
}

export const versionBody = targetBody;
