import { z } from 'zod';
import { decimalPattern } from './decimal';

/**
 * Правила полей форм. Те же ограничения проверяет backend; здесь — чтобы подсказать
 * сразу и по-русски, не дожидаясь ответа.
 */

const tooLong = (max: number) => `Не длиннее ${max} символов`;

export const requiredText = (max: number) =>
  z.string().trim().min(1, 'Заполните поле').max(max, tooLong(max));

export const optionalText = (max: number) =>
  z.string().trim().max(max, tooLong(max));

/** «1 500,50» → «1500.50»: в API число уходит строкой с точкой. */
export const toDecimal = (value: string) =>
  value.replace(/\s/g, '').replace(',', '.');

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

export const money = () =>
  z
    .string()
    .refine(
      (value) => MONEY.test(toDecimal(value)),
      'Сумма: число, до 2 знаков после точки',
    );

/** Положительное число с ограничением цифр, как у колонки numeric. */
export const positiveDecimal = (integer: number, fraction: number) =>
  z
    .string()
    .refine(
      (value) => decimalPattern(integer, fraction).test(toDecimal(value)),
      `Больше нуля, до ${fraction} знаков после точки`,
    );

/** Знаков после запятой без хвостовых нулей: «8,50» → 1. */
export const fractionDigits = (value: string) =>
  (toDecimal(value).split('.')[1] ?? '').replace(/0+$/, '').length;

/** Пустая строка — не указано. */
export const optional = <T extends z.ZodType<string>>(schema: T) =>
  z.union([z.literal(''), schema]);

/** Значение для API: пустая строка — null. */
export const orNull = (value: string) => {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

export const decimalOrNull = (value: string) => {
  const trimmed = orNull(value);
  return trimmed === null ? null : toDecimal(trimmed);
};

/** «Действует по» не раньше «Действует с». */
export function checkPeriod(
  { validFrom, validTo }: { validFrom: string; validTo: string },
  context: z.RefinementCtx,
) {
  if (validFrom && validTo && validTo < validFrom) {
    context.addIssue({
      code: 'custom',
      path: ['validTo'],
      message: 'Дата окончания раньше даты начала',
    });
  }
}
