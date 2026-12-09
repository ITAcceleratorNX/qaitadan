import { z } from 'zod';
import type {
  CreateSpecializationDto,
  CreateWorkUnitDto,
  DirectionResponse,
  SpecializationResponse,
  UpdateDirectionDto,
  WorkUnitResponse,
} from '../../shared/api/schema';
import { requiredText } from '../../shared/lib/schema';

/** Ограничения — как в backend (platform/reference-data/reference.dto.ts). */
const CODE = /^[A-Z][A-Z0-9_]*$/;
const MAX_NAME = 100;
const MAX_SORT_ORDER = 10_000;

const code = z
  .string()
  .trim()
  .max(50, 'Не длиннее 50 символов')
  .regex(CODE, 'Заглавные латинские буквы, цифры и _, первая — буква');

/** Пустая строка — порядок по умолчанию (в конце списка). */
/** Целое число из поля формы: порядок и точность — не деньги и не объёмы. */
const toInteger = (value: string) => Number.parseInt(value, 10);

const sortOrder = z
  .string()
  .trim()
  .refine(
    (value) =>
      value === '' ||
      (/^\d{1,5}$/.test(value) && toInteger(value) <= MAX_SORT_ORDER),
    `Целое число от 0 до ${MAX_SORT_ORDER}`,
  );

const toSortOrder = (value: string) =>
  value.trim() === '' ? undefined : toInteger(value);

/* Единица работ */

export const workUnitSchema = z.object({
  // Код задаётся при создании и потом не меняется: у старых записей он уже верный
  code,
  name: requiredText(MAX_NAME),
  sortOrder,
  quantityType: z.enum(['INTEGER', 'DECIMAL']),
  quantityPrecision: z.enum(['1', '2', '3']),
});

export type WorkUnitForm = z.infer<typeof workUnitSchema>;

export function workUnitValues(unit: WorkUnitResponse | null): WorkUnitForm {
  return {
    code: unit?.code ?? '',
    name: unit?.name ?? '',
    sortOrder: unit ? String(unit.sortOrder) : '',
    quantityType: unit?.quantityType ?? 'INTEGER',
    // У целой единицы точность не показывается; для дробной по умолчанию 3 знака
    quantityPrecision:
      unit && unit.quantityPrecision > 0
        ? (String(unit.quantityPrecision) as '1' | '2' | '3')
        : '3',
  };
}

/** Тип количества сохраняется как точность: 0 — целое, 1–3 — дробное. */
export function workUnitBody(values: WorkUnitForm): CreateWorkUnitDto {
  return {
    code: values.code.trim(),
    name: values.name.trim(),
    sortOrder: toSortOrder(values.sortOrder),
    quantityPrecision:
      values.quantityType === 'INTEGER'
        ? 0
        : toInteger(values.quantityPrecision),
  };
}

/* Специализация */

export const specializationSchema = z.object({
  code,
  name: requiredText(MAX_NAME),
  directionIds: z.array(z.string()),
});

export type SpecializationForm = z.infer<typeof specializationSchema>;

export function specializationValues(
  item: SpecializationResponse | null,
): SpecializationForm {
  return {
    code: item?.code ?? '',
    name: item?.name ?? '',
    directionIds: item?.directionIds ?? [],
  };
}

export function specializationBody(
  values: SpecializationForm,
): CreateSpecializationDto {
  return {
    code: values.code.trim(),
    name: values.name.trim(),
    directionIds: values.directionIds,
  };
}

/* Направление */

export const directionSchema = z.object({
  name: requiredText(MAX_NAME),
  sortOrder,
  color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Цвет в формате #RRGGBB'),
});

export type DirectionForm = z.infer<typeof directionSchema>;

export function directionValues(direction: DirectionResponse): DirectionForm {
  return {
    name: direction.name,
    sortOrder: String(direction.sortOrder),
    color: direction.color,
  };
}

export function directionBody(values: DirectionForm): UpdateDirectionDto {
  return {
    name: values.name.trim(),
    sortOrder: toSortOrder(values.sortOrder),
    // backend принимает цвет заглавными буквами
    color: values.color.trim().toUpperCase(),
  };
}
