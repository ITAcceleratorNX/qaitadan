import type {
  RateCardTierResponse,
  RoleRateCardResponse,
} from '../../shared/api/schema';
import { formatMoney, formatQuantity } from '../../shared/lib/format';
import { NotSet } from '../../shared/ui/Versions';

/** «от 0 включительно до 45 не включительно» / «от 45 включительно, без границы». */
export function tierRange(tier: RateCardTierResponse) {
  const from = `от ${formatQuantity(tier.fromVolume)} ${tier.fromInclusive ? 'включительно' : 'не включительно'}`;
  if (tier.toVolume === null) return `${from}, без верхней границы`;
  return `${from} до ${formatQuantity(tier.toVolume)} ${tier.toInclusive ? 'включительно' : 'не включительно'}`;
}

/** Суммы ставки по её схеме; пустые значения — «Не задано». */
export function RateAmounts({ card }: { card: RoleRateCardResponse }) {
  const parts = [
    card.baseSalary !== null && `Оклад ${formatMoney(card.baseSalary)}`,
    card.ratePerProject !== null &&
      `За проект ${formatMoney(card.ratePerProject)}`,
    card.plannedProjectsPerPerson !== null &&
      `Проектов в плане: ${card.plannedProjectsPerPerson}`,
  ].filter(Boolean);
  if (card.tiers.length)
    return (
      <ul className="plain-list">
        {card.tiers.map((tier) => (
          <li key={tier.id}>
            {card.workUnit?.name}: {tierRange(tier)} — {formatMoney(tier.rate)}
          </li>
        ))}
      </ul>
    );
  return parts.length ? <>{parts.join(' · ')}</> : <NotSet />;
}
