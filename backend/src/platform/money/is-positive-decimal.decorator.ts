import { Matches } from 'class-validator';

interface DecimalFormat {
  /** Цифр до точки. */
  readonly integer: number;
  /** Цифр после точки. */
  readonly fraction: number;
}

/**
 * Положительное число строкой, без потери точности (§11.5): курс валюты, коэффициент.
 * Размеры должны совпадать с колонкой numeric, для numeric(18,6) — { integer: 12, fraction: 6 }.
 */
export function IsPositiveDecimal({
  integer,
  fraction,
}: DecimalFormat): PropertyDecorator {
  const pattern = new RegExp(
    `^(?!0+(\\.0+)?$)\\d{1,${integer}}(\\.\\d{1,${fraction}})?$`,
  );
  return Matches(pattern, {
    message: `$property must be a positive number as a string, up to ${integer} digits before and ${fraction} after the point`,
  });
}
