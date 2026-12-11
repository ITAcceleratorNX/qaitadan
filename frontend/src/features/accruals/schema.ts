import { z } from 'zod';
import { optionalText, requiredText, toDecimal } from '../../shared/lib/schema';

const SIGNED_MONEY = /^-?\d{1,12}(\.\d{1,2})?$/;

/** Корректировка: сумма со знаком, не ноль, и причина (ADR-29 D6). */
export const adjustmentSchema = z.object({
  amount: z
    .string()
    .refine(
      (value) => SIGNED_MONEY.test(toDecimal(value)),
      'Сумма со знаком: например −20000 или 5000,50',
    )
    .refine(
      (value) => !/^-?0*(\.0*)?$/.test(toDecimal(value)),
      'Корректировка не может быть нулевой',
    ),
  reason: requiredText(500),
});
export type AdjustmentForm = z.infer<typeof adjustmentSchema>;

export const reasonSchema = z.object({ reason: requiredText(1000) });
export type ReasonForm = z.infer<typeof reasonSchema>;

export const basisSchema = z.object({ comment: optionalText(1000) });
export type BasisForm = z.infer<typeof basisSchema>;
