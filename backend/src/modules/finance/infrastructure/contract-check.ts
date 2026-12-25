import type { Prisma } from '@prisma/client';
import { MoneyDecimal } from '../../../platform/money/money';

/** Договорный чек в KZT по снимку курса версии; без курса — неизвестен. */
export function checkKzt(
  version: Prisma.ContractVersionGetPayload<{
    select: { amount: true; currency: true; fxRate: true };
  }> | null,
): string | null {
  if (!version) return null;
  if (version.currency === 'KZT') return version.amount.toFixed(2);
  return version.fxRate
    ? new MoneyDecimal(version.amount.toString())
        .times(version.fxRate.toString())
        .toFixed(2)
    : null;
}
