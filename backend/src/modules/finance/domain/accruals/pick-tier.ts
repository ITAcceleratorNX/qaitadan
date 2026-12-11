import type Decimal from 'decimal.js';

export interface PaymentTier {
  readonly fromVolume: string;
  readonly toVolume: string | null;
  readonly fromInclusive: boolean;
  readonly toInclusive: boolean;
  readonly rate: string;
}

export type TierChoice =
  | { readonly tier: PaymentTier }
  | { readonly blocker: 'TIER_MISSING' | 'RATE_CONFLICT' };

/**
 * Диапазон тарифа для значения: объём работы или длительность ролика в секундах (ADR-29 D2).
 * Пересечения запрещает база; если всё же подошло несколько — блокер, а не выбор наугад.
 */
export function pickTier(
  tiers: readonly PaymentTier[],
  value: Decimal,
): TierChoice {
  const matches = tiers.filter(
    (tier) =>
      (tier.fromInclusive
        ? value.gte(tier.fromVolume)
        : value.gt(tier.fromVolume)) &&
      (tier.toVolume === null ||
        (tier.toInclusive
          ? value.lte(tier.toVolume)
          : value.lt(tier.toVolume))),
  );
  const [tier] = matches;
  if (!tier) return { blocker: 'TIER_MISSING' };
  if (matches.length > 1) return { blocker: 'RATE_CONFLICT' };
  return { tier };
}
