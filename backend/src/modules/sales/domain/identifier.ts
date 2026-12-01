import { DomainError } from '../../../platform/errors/domain-error';

/** Контрольный разряд ИИН/БИН: два цикла mod 11. Приказ МВД РК №521, 29.06.2023. */
export function isValidIdentifier(value: string): boolean {
  if (!/^\d{12}$/.test(value) || /^0+$/.test(value)) return false;
  const digits = Array.from(value, (digit) => digit.charCodeAt(0) - 48);
  const checksum = (shift: number) =>
    digits
      .slice(0, 11)
      .reduce(
        (sum, digit, index) => sum + digit * (((index + shift) % 11) + 1),
        0,
      ) % 11;
  const first = checksum(0);
  const check = first === 10 ? checksum(2) : first;
  return check !== 10 && check === digits[11];
}
export function assertIdentifier(value: string | null | undefined): void {
  if (value != null && !isValidIdentifier(value))
    throw new DomainError('CLIENT_IDENTIFIER_INVALID');
}
