import { z } from 'zod';
import type { FinancialParametersInputDto } from '../../shared/api/schema';
import { compare, movePoint } from '../../shared/lib/decimal';
import { today } from '../../shared/lib/format';
import { requiredText, toDecimal } from '../../shared/lib/schema';
import type { Profile } from './api';

/** Суммы — numeric(14,2), как проверяет backend. */
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
/** Процент 0–100 до 4 знаков: в API это доля до 6 знаков. */
const PERCENT = /^\d{1,3}(\.\d{1,4})?$/;

const money = (positive: boolean) =>
  z
    .string()
    .trim()
    .min(1, 'Укажите сумму')
    .refine(
      (value) => MONEY.test(toDecimal(value)),
      'Сумма: не меньше нуля, до 2 знаков после запятой',
    )
    .refine(
      (value) =>
        !positive ||
        !MONEY.test(toDecimal(value)) ||
        compare(toDecimal(value), '0') > 0,
      'Сумма больше нуля',
    );

export const profileSchema = z.object({
  name: requiredText(200),
  effectiveFrom: z.string().min(1, 'Укажите дату'),
  plannedProjectsCount: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,8}$/, 'Целое число проектов больше нуля'),
  avgAgencyCheck: money(true),
  taxRate: z
    .string()
    .trim()
    .min(1, 'Укажите процент')
    .refine(
      (value) =>
        PERCENT.test(toDecimal(value)) && compare(toDecimal(value), '100') <= 0,
      'Процент от 0 до 100, до 4 знаков после запятой',
    ),
  monthlyAdminExpenses: money(false),
  reason: requiredText(1000),
});

export type ProfileForm = z.infer<typeof profileSchema>;

/**
 * Значения формы: из черновика или как продолжение действующей версии. Налог в
 * API — доля (0.03), в форме — процент (3).
 */
export function profileValues(source: Profile | null | undefined): ProfileForm {
  return {
    name: source?.name ?? 'Финансовый профиль агентства',
    effectiveFrom:
      source?.status === 'DRAFT'
        ? source.effectiveFrom
        : source && source.effectiveFrom >= today()
          ? ''
          : today(),
    plannedProjectsCount: source ? String(source.plannedProjectsCount) : '',
    avgAgencyCheck: source?.avgAgencyCheck ?? '',
    taxRate: source ? movePoint(source.taxRate, 2) : '',
    monthlyAdminExpenses: source?.monthlyAdminExpenses ?? '',
    reason: '',
  };
}

export function profileBody(values: ProfileForm): FinancialParametersInputDto {
  return {
    name: values.name.trim(),
    effectiveFrom: values.effectiveFrom,
    plannedProjectsCount: Number.parseInt(values.plannedProjectsCount, 10),
    avgAgencyCheck: toDecimal(values.avgAgencyCheck.trim()),
    taxRate: movePoint(toDecimal(values.taxRate.trim()), -2),
    monthlyAdminExpenses: toDecimal(values.monthlyAdminExpenses.trim()),
    reason: values.reason.trim(),
  };
}
