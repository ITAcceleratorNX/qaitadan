import { Matches, type ValidationOptions } from 'class-validator';

/** До 12 цифр в целой части и до 2 знаков после точки — ровно то, что хранит numeric(14,2). */
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const SIGNED_MONEY = /^-?\d{1,12}(\.\d{1,2})?$/;

/**
 * Денежная сумма во входящем DTO — строка, а не number (§11.5): "150000" или "150000.50".
 * float теряет точность ещё до сервера, поэтому @IsNumber для денег не используется.
 */
export function IsMoney(
  options: { allowNegative?: boolean } & ValidationOptions = {},
): PropertyDecorator {
  const { allowNegative = false, ...validationOptions } = options;
  return Matches(allowNegative ? SIGNED_MONEY : MONEY, {
    message: `$property must be an amount like "150000" or "150000.50"${
      allowNegative ? '' : ' (not negative)'
    }`,
    ...validationOptions,
  });
}
