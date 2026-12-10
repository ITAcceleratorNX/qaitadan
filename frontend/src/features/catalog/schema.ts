import { z } from 'zod';
import type {
  PackageItemResponse,
  PackageResponse,
  ServiceResponse,
} from '../../shared/api/schema';
import { today } from '../../shared/lib/format';
import {
  checkPeriod,
  decimalOrNull,
  money,
  optional,
  optionalText,
  orNull,
  positiveDecimal,
  requiredText,
  toDecimal,
} from '../../shared/lib/schema';

/** Размеры колонок numeric — как в backend (catalog.dto.ts). */
const volume = () => positiveDecimal(9, 3);
const quantity = () => positiveDecimal(8, 2);

/** Общие поля услуги и пакета; пустая строка — не указано. */
const catalogShape = {
  name: requiredText(200),
  description: optionalText(2000),
  directionId: z.string(),
  responsibleEmployeeId: z.string(),
  validFrom: z.string(),
  validTo: z.string(),
};

type CatalogRecord = {
  name: string;
  description: string | null;
  direction: { id: string } | null;
  responsibleEmployee: { id: string } | null;
  validFrom: string | null;
  validTo: string | null;
};

/** Новая запись относится к направлению, которое выбрано в шапке. */
function catalogValues(item: CatalogRecord | null, directionId?: string) {
  return {
    name: item?.name ?? '',
    description: item?.description ?? '',
    directionId: (item ? item.direction?.id : directionId) ?? '',
    responsibleEmployeeId: item?.responsibleEmployee?.id ?? '',
    validFrom: item ? (item.validFrom ?? '') : today(),
    validTo: item?.validTo ?? '',
  };
}

function catalogBody(values: z.infer<z.ZodObject<typeof catalogShape>>) {
  return {
    name: values.name.trim(),
    description: orNull(values.description),
    directionId: orNull(values.directionId),
    responsibleEmployeeId: orNull(values.responsibleEmployeeId),
    validFrom: orNull(values.validFrom),
    validTo: orNull(values.validTo),
  };
}

/** Объём без единицы работ не имеет смысла, и наоборот. */
function checkVolume(
  value: { volume: string; workUnitId: string },
  context: z.RefinementCtx,
  path = 'volume',
) {
  if (value.workUnitId && !value.volume.trim()) {
    context.addIssue({
      code: 'custom',
      path: [path],
      message: 'Укажите объём',
    });
  }
}

const SERVICE_TYPES = [
  'MONTHLY',
  'ONE_TIME',
] as const satisfies readonly ServiceResponse['type'][];

export const serviceSchema = z
  .object({
    ...catalogShape,
    type: z.enum(SERVICE_TYPES),
    unitPrice: optional(money()),
    priceValidFrom: z.string(),
    billingUnit: requiredText(50),
    workScope: optionalText(500),
    volume: optional(volume()),
    workUnitId: z.string(),
    specializationIds: z.array(z.string()),
  })
  .superRefine(checkPeriod)
  .superRefine((value, context) => {
    checkVolume(value, context);
  });

export type ServiceForm = z.infer<typeof serviceSchema>;

export function serviceValues(
  service: ServiceResponse | null,
  directionId?: string,
): ServiceForm {
  return {
    ...catalogValues(service, directionId),
    type: service?.type ?? 'MONTHLY',
    priceValidFrom: '',
    unitPrice: service?.unitPrice ?? '',
    billingUnit: service?.billingUnit ?? 'месяц',
    workScope: service?.workScope ?? '',
    volume: service?.baseVolume ?? '',
    workUnitId: service?.workUnit?.id ?? '',
    specializationIds: service?.specializationIds ?? [],
  };
}

export function serviceBody(values: ServiceForm) {
  return {
    ...catalogBody(values),
    type: values.type,
    ...(values.priceValidFrom ? { priceValidFrom: values.priceValidFrom } : {}),
    unitPrice: decimalOrNull(values.unitPrice),
    billingUnit: values.billingUnit.trim(),
    workScope: orNull(values.workScope),
    workUnitId: orNull(values.workUnitId),
    baseVolume: decimalOrNull(values.volume),
    specializationIds: values.specializationIds,
  };
}

const ITEM_SOURCES = [
  'CATALOG',
  'MANUAL',
] as const satisfies readonly PackageItemResponse['source'][];

const itemSchema = z
  .object({
    source: z.enum(ITEM_SOURCES),
    serviceId: z.string(),
    name: requiredText(200),
    workScope: optionalText(500),
    quantity: quantity(),
    unitPrice: money(),
    volume: optional(volume()),
    workUnitId: z.string(),
    /** Сохранённые значения: их можно оставить, даже если запись ушла в архив */
    saved: z.object({ serviceId: z.string(), workUnitId: z.string() }),
  })
  .superRefine((item, context) => {
    checkVolume(item, context);
    if (item.source === 'CATALOG' && !item.serviceId) {
      context.addIssue({
        code: 'custom',
        path: ['serviceId'],
        message: 'Выберите услугу',
      });
    }
  });

export type PackageItemForm = z.infer<typeof itemSchema>;

export const packageSchema = z
  .object({
    ...catalogShape,
    price: optional(money()),
    priceValidFrom: z.string(),
    items: z.array(itemSchema).min(1, 'Добавьте хотя бы одну позицию'),
  })
  .superRefine(checkPeriod)
  .superRefine((value, context) => {
    const catalog = value.items.filter((item) => item.source === 'CATALOG');
    if (!catalog.length)
      context.addIssue({
        code: 'custom',
        path: ['items'],
        message: 'Добавьте хотя бы одну услугу из каталога',
      });
    const ids = new Set<string>();
    value.items.forEach((item, i) => {
      if (item.source !== 'CATALOG' || !item.serviceId) return;
      if (ids.has(item.serviceId))
        context.addIssue({
          code: 'custom',
          path: ['items', i, 'serviceId'],
          message: 'Услуга уже добавлена',
        });
      ids.add(item.serviceId);
    });
  });

export type PackageForm = z.infer<typeof packageSchema>;

export const emptyItem = (
  source: PackageItemForm['source'],
): PackageItemForm => ({
  source,
  serviceId: '',
  name: '',
  workScope: '',
  quantity: '1',
  unitPrice: '',
  volume: '',
  workUnitId: '',
  saved: { serviceId: '', workUnitId: '' },
});

const itemValues = (item: PackageItemResponse): PackageItemForm => ({
  source: item.source,
  serviceId: item.serviceId ?? '',
  name: item.name,
  workScope: item.workScope ?? '',
  quantity: item.quantity,
  unitPrice: item.unitPrice,
  volume: item.volume ?? '',
  workUnitId: item.workUnit?.id ?? '',
  saved: {
    serviceId: item.serviceId ?? '',
    workUnitId: item.workUnit?.id ?? '',
  },
});

export function packageValues(
  pkg: PackageResponse | null,
  directionId?: string,
): PackageForm {
  return {
    ...catalogValues(pkg, directionId),
    price: pkg?.price ?? '',
    priceValidFrom: '',
    items: pkg ? pkg.items.map(itemValues) : [emptyItem('CATALOG')],
  };
}

export function packageBody(values: PackageForm) {
  return {
    ...catalogBody(values),
    price: decimalOrNull(values.price),
    ...(values.priceValidFrom ? { priceValidFrom: values.priceValidFrom } : {}),
    items: values.items.map((item) => ({
      source: item.source,
      serviceId: item.source === 'CATALOG' ? orNull(item.serviceId) : null,
      name: item.name.trim(),
      workScope: orNull(item.workScope),
      quantity: toDecimal(item.quantity),
      unitPrice: toDecimal(item.unitPrice),
      workUnitId: orNull(item.workUnitId),
      volume: decimalOrNull(item.volume),
    })),
  };
}

/** Услуга заполняет позицию своими значениями, дальше их можно изменить. */
export const fromService = (service: ServiceResponse) => ({
  name: service.name,
  workScope: service.workScope ?? '',
  unitPrice: service.unitPrice ?? '',
  volume: service.baseVolume ?? '',
  workUnitId: service.workUnit?.id ?? '',
});
