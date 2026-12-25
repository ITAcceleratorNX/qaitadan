import type { RoleRateCardResponse } from '../../shared/api/schema';
import { savedPayRules } from '../rates/payRules';
import { emptyTier } from '../rates/tiers';
import { TERM_FIELDS, tiersOf, type TermForm } from './schema';

/**
 * Шаблон из базовой ставки: суммы копируются в форму и дальше хранятся в
 * условиях сотрудника — изменение базовой ставки их не меняет (ТЗ №3 §6.1).
 */
export function templateValues(card: RoleRateCardResponse): Partial<TermForm> {
  const { scheme } = card;
  return {
    ...savedPayRules(card),
    baseRateCardId: card.id,
    scheme,
    specializationId: TERM_FIELDS[scheme].scope
      ? (card.specialization?.id ?? '')
      : '',
    directionId: TERM_FIELDS[scheme].scope ? (card.direction?.id ?? '') : '',
    fixedAmount: card.baseSalary ?? '',
    perProjectAmount: card.ratePerProject ?? '',
    plannedProjectsPerPerson: card.plannedProjectsPerPerson ?? '',
    workUnitId: card.workUnit?.id ?? '',
    tierBasis: card.tierBasis,
    tierUnitId: '',
    unitMode: card.tiers.length ? 'TIERS' : 'RATE',
    tiers: card.tiers.length ? tiersOf(card.tiers) : [emptyTier()],
  };
}
