import { z } from 'zod';
import type {
  CalculationFieldsDto,
  CalculationResponse,
} from '../../../shared/api/schema';
import { money, positiveDecimal, toDecimal } from '../../../shared/lib/schema';

const emptyOr = <T extends z.ZodType<string>>(schema: T) =>
  z.union([z.literal(''), schema]);

export const calculationSchema = z.object({
  price: emptyOr(money()),
  serviceIds: z.array(z.string()),
  packageIds: z.array(z.string()),
  resources: z.array(
    z.object({
      projectRoleId: z.string().min(1, 'Выберите роль'),
      quantity: z
        .string()
        .refine(
          (v) => /^\d{1,3}$/.test(v) && +v >= 1 && +v <= 100,
          'Целое число от 1 до 100',
        ),
      participates: z.boolean(),
      units: emptyOr(positiveDecimal(9, 3)),
      manualAmount: emptyOr(money()),
    }),
  ),
});
export type CalculationForm = z.infer<typeof calculationSchema>;

export const EMPTY_RESOURCE = {
  projectRoleId: '',
  quantity: '1',
  participates: true,
  units: '',
  manualAmount: '',
};

const orNull = (value: string) => (value ? toDecimal(value) : null);

/** Тело запроса: пустые поля — null, суммы строками. Итогов клиент не передаёт. */
export function calculationBody(values: CalculationForm): CalculationFieldsDto {
  return {
    price: orNull(values.price),
    services: [
      ...values.serviceIds.map((serviceId) => ({ serviceId })),
      ...values.packageIds.map((packageId) => ({ packageId })),
    ],
    resources: values.resources
      .filter((r) => r.projectRoleId)
      .map((r) => ({
        projectRoleId: r.projectRoleId,
        quantity: Number.parseInt(r.quantity, 10),
        participates: r.participates,
        units: orNull(r.units),
        manualAmount: orNull(r.manualAmount),
      })),
  };
}

/** Форма из сохранённой версии: новая версия на 1.6 начинается с предыдущей. */
export function calculationValues(
  version?: CalculationResponse,
): CalculationForm {
  if (!version)
    return {
      price: '',
      serviceIds: [],
      packageIds: [],
      resources: [EMPTY_RESOURCE],
    };
  return {
    price: version.price ?? '',
    serviceIds: version.services.map((s) => s.serviceId),
    packageIds: [],
    resources: version.resources.map((r) => ({
      projectRoleId: r.projectRoleId,
      quantity: String(r.quantity),
      participates: r.participates,
      units: r.units ?? '',
      manualAmount: r.manualAmount ?? '',
    })),
  };
}
