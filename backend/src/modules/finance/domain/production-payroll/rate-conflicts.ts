import { projectRateAmount } from '../payroll-components';
import { overlap } from './month-calendar';
import type { DateRange, ParticipationInput } from './types';

/** Назначение и позиция объёма, по которым одну работу оплачивают две разные ставки. */
export interface RateConflicts {
  readonly rate: (assignmentId: string, segment: DateRange) => boolean;
  readonly piece: (assignmentId: string | null, item: string | null) => boolean;
}

interface Claim extends DateRange {
  readonly assignmentId: string;
  readonly item: string;
  readonly byPiece: boolean;
}

/**
 * Две несовместимые ставки за одну работу (ТЗ 3.2 §3): один человек в двух ролях взял одну
 * позицию объёма, и в одни дни она оплачивается и ставкой за проект, и поштучно. Обе части
 * ждут решения: выбрать между ними система не вправе.
 */
export function rateConflicts(
  participations: readonly ParticipationInput[],
): RateConflicts {
  const byWork = new Map<string, Claim[]>();
  for (const part of participations)
    for (const segment of part.segments) {
      const { term } = segment;
      if (!term) continue;
      const byPiece = term.scheme === 'PER_UNIT';
      if (!byPiece && projectRateAmount(term) === undefined) continue;
      for (const { scopeItemId: item } of part.scope) {
        const key = `${part.employeeId}:${item}`;
        const { from, to } = segment;
        byWork.set(key, [
          ...(byWork.get(key) ?? []),
          { assignmentId: part.assignmentId, item, byPiece, from, to },
        ]);
      }
    }
  const disputed = [...byWork.values()].flatMap((claims) =>
    claims.filter((claim) =>
      claims.some(
        (other) => other.byPiece !== claim.byPiece && overlap(claim, other),
      ),
    ),
  );
  return {
    rate: (assignmentId, segment) =>
      disputed.some(
        (claim) =>
          !claim.byPiece &&
          claim.assignmentId === assignmentId &&
          claim.from === segment.from,
      ),
    piece: (assignmentId, item) =>
      disputed.some(
        (claim) =>
          claim.byPiece &&
          claim.assignmentId === assignmentId &&
          claim.item === item,
      ),
  };
}
