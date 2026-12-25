/**
 * Десятичные числа строкой, без потери точности (§11.5): суммы, количество и объёмы.
 * Внутри — BigInt в минимальных долях, поэтому 0.1 + 0.2 даёт ровно 0.3.
 */

type Scaled = { units: bigint; scale: number };

const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

/** Положительное число с ограничением цифр — как проверяет backend (IsPositiveDecimal). */
export function decimalPattern(integer: number, fraction: number): RegExp {
  return new RegExp(
    `^(?!0+(\\.0+)?$)\\d{1,${integer}}(\\.\\d{1,${fraction}})?$`,
  );
}

function parse(value: string): Scaled {
  const match = DECIMAL.exec(value.trim());
  if (!match) throw new Error(`Не число: ${value}`);
  const [, sign = '', integer = '0', fraction = ''] = match;
  return {
    units: BigInt(`${sign}${integer}${fraction}`),
    scale: fraction.length,
  };
}

const rescale = ({ units, scale }: Scaled, to: number): bigint =>
  units * 10n ** BigInt(to - scale);

function format({ units, scale }: Scaled): string {
  const negative = units < 0n;
  const digits = (negative ? -units : units)
    .toString()
    .padStart(scale + 1, '0');
  const integer = digits.slice(0, digits.length - scale);
  const fraction = scale > 0 ? `.${digits.slice(-scale)}` : '';
  return `${negative ? '-' : ''}${integer}${fraction}`;
}

/** Строка — число, которое можно считать. */
export function isDecimal(value: string): boolean {
  return DECIMAL.test(value.trim());
}

export function multiply(a: string, b: string): string {
  const x = parse(a);
  const y = parse(b);
  return format({ units: x.units * y.units, scale: x.scale + y.scale });
}

export function sum(values: readonly string[]): string {
  const parsed = values.map(parse);
  const scale = Math.max(0, ...parsed.map((value) => value.scale));
  const units = parsed.reduce(
    (total, value) => total + rescale(value, scale),
    0n,
  );
  return format({ units, scale });
}

export const subtract = (a: string, b: string): string =>
  sum([a, b.startsWith('-') ? b.slice(1) : `-${b}`]);

/** Округление до digits знаков, половина — от нуля, как Money на backend. */
export function round(value: string, digits: number): string {
  const { units, scale } = parse(value);
  if (scale <= digits)
    return format({ units: rescale({ units, scale }, digits), scale: digits });
  const divisor = 10n ** BigInt(scale - digits);
  const half = divisor / 2n;
  const rounded = (units + (units < 0n ? -half : half)) / divisor;
  return format({ units: rounded, scale: digits });
}

/** Есть ли ненулевая дробная часть: тиыны показываются, только если они есть. */
export function hasFraction(value: string): boolean {
  return /\.\d*[1-9]/.test(value);
}

/** Сравнение без перевода в число: −1, 0 или 1. */
export function compare(a: string, b: string): -1 | 0 | 1 {
  const x = parse(a);
  const y = parse(b);
  const scale = Math.max(x.scale, y.scale);
  const difference = rescale(x, scale) - rescale(y, scale);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

/**
 * Сдвиг запятой без float: movePoint('0.03', 2) = '3', movePoint('12.5', -2) =
 * '0.125'. Хвостовые нули дробной части убираются. Так процент переводится в долю.
 */
export function movePoint(value: string, places: number): string {
  const { units, scale } = parse(value);
  const next = scale - places;
  const result =
    next >= 0
      ? format({ units, scale: next })
      : format({ units: units * 10n ** BigInt(-next), scale: 0 });
  return result.includes('.') ? result.replace(/\.?0+$/, '') : result;
}
