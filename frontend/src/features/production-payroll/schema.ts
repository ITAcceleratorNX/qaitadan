import { z } from 'zod';
import {
  decimalOrNull,
  money,
  optional,
  orNull,
  requiredText,
  toDecimal,
} from '../../shared/lib/schema';
import { adjustmentSchema as signedAmount } from '../accruals/schema';

/** Поправка: сумма со знаком и причина — как в общем реестре начислений, плюс получатель и месяц. */
export const adjustmentSchema = signedAmount.extend({
  employeeId: z.string().min(1, 'Выберите получателя'),
  month: z.string().min(1),
});
export type AdjustmentForm = z.infer<typeof adjustmentSchema>;

export const adjustmentBody = ({
  amount,
  reason,
  ...form
}: AdjustmentForm) => ({
  ...form,
  amount: toDecimal(amount),
  reason: reason.trim(),
});

export const commissionSchema = z.object({
  clientPaidOn: z.string(),
  baseAmount: optional(money()),
  reason: requiredText(1000),
});
export type CommissionForm = z.infer<typeof commissionSchema>;

export const commissionBody = (form: CommissionForm) => ({
  clientPaidOn: orNull(form.clientPaidOn),
  baseAmount: decimalOrNull(form.baseAmount),
  reason: form.reason.trim(),
});

/** Пустая сумма отменяет внесённую; пока суммы нет, отменять нечего. */
export const salarySchema = (hasAmount: boolean) =>
  z.object({
    amount: hasAmount ? optional(money()) : money(),
    reason: requiredText(1000),
  });
export type SalaryForm = z.infer<ReturnType<typeof salarySchema>>;

export const salaryBody = (form: SalaryForm) => ({
  amount: decimalOrNull(form.amount),
  reason: form.reason.trim(),
});
