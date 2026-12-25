interface TermScope {
  readonly specializationId: string | null;
  readonly directionId: string | null;
}

/**
 * Самые точные базовые условия для роли и направления: сначала по специализации, затем по
 * направлению. Несколько строк — вариантов на одном уровне больше одного, выбирает человек.
 */
export function closestTerms<Term extends TermScope>(
  terms: readonly Term[],
  target: TermScope,
): Term[] {
  const fits = (own: string | null, wanted: string | null) =>
    own === null || own === wanted;
  const rank = (term: Term) =>
    (term.specializationId ? 2 : 0) + (term.directionId ? 1 : 0);
  const suitable = terms.filter(
    (term) =>
      fits(term.specializationId, target.specializationId) &&
      fits(term.directionId, target.directionId),
  );
  const best = Math.max(-1, ...suitable.map(rank));
  return suitable.filter((term) => rank(term) === best);
}
