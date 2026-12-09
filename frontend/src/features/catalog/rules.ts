import type { z } from 'zod';
import { toDecimal } from '../../shared/lib/schema';
import { packageSchema, serviceSchema } from './schema';

/* Проверки, которым нужны справочники: точность единицы и совместимость направлений. */

/** Единица работ с точностью: 0 — целое количество, 1–3 — знаков после запятой. */
export type UnitPrecision = {
  id: string;
  name: string;
  quantityPrecision: number;
};

/** Знаков после запятой без хвостовых нулей: «8,50» → 1. */
const fractionDigits = (value: string) =>
  (toDecimal(value).split('.')[1] ?? '').replace(/0+$/, '').length;

/** Дробный объём — только у дробной единицы и не точнее её (ТЗ №3 §4.1). */
function checkPrecision(
  value: { volume: string; workUnitId: string },
  units: readonly UnitPrecision[],
  context: z.RefinementCtx,
  path: (string | number)[],
) {
  const unit = units.find(({ id }) => id === value.workUnitId);
  if (!unit || !value.volume.trim()) return;
  if (fractionDigits(value.volume) <= unit.quantityPrecision) return;
  context.addIssue({
    code: 'custom',
    path,
    message:
      unit.quantityPrecision === 0
        ? `«${unit.name}» — только целое количество`
        : `«${unit.name}» — не больше ${unit.quantityPrecision} знаков после запятой`,
  });
}

/** Схема услуги с проверкой объёма по точности выбранной единицы. */
export const serviceSchemaFor = (units: readonly UnitPrecision[]) =>
  serviceSchema.superRefine((value, context) => {
    checkPrecision(value, units, context, ['volume']);
  });

export const packageSchemaFor = (units: readonly UnitPrecision[]) =>
  packageSchema.superRefine((value, context) => {
    value.items.forEach((item, index) => {
      checkPrecision(item, units, context, ['items', index, 'volume']);
    });
  });

type DirectionScoped = { directionIds: readonly string[] };

/**
 * Специализация подходит услуге, если она общая (без направлений) или есть
 * в направлении услуги. Услуге всех направлений подходят только общие.
 */
export const fitsDirection = (
  specialization: DirectionScoped,
  directionId: string,
) =>
  specialization.directionIds.length === 0 ||
  (directionId !== '' && specialization.directionIds.includes(directionId));

/** Услуга пакета: общая или того же направления, что и пакет. */
export const serviceFitsPackage = (
  service: { direction: { id: string } | null },
  directionId: string,
) => service.direction === null || service.direction.id === directionId;
