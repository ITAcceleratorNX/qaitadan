import Decimal from 'decimal.js';
import { DomainError } from '../../../platform/errors/domain-error';
import { addDays } from '../../../platform/time/business-date';

/** Участие в роли: [from, to), to = null — бессрочно; доля в процентах строкой. */
export interface ShareSlice {
  readonly from: string;
  readonly to: string | null;
  readonly share: string;
}

const HUNDRED = new Decimal(100);
const SHARE = /^(?:\d{1,2}(?:\.\d{1,4})?|100(?:\.0{1,4})?)$/;

/** Доля больше 0 и не выше 100, до четырёх знаков; значение не округляется. */
export function assertShare(value: string) {
  if (!SHARE.test(value) || new Decimal(value).lte(0))
    throw new DomainError('ASSIGNMENT_SHARE_INVALID', {
      field: 'sharePercent',
    });
}

const covers = (s: ShareSlice, day: string) =>
  s.from <= day && (s.to === null || s.to > day);

/**
 * Свободная доля роли на отрезках интервала [from, to): где другие участники уже заняли
 * часть роли. Отрезки без изменений склеиваются.
 */
export function freeShares(
  others: readonly ShareSlice[],
  from: string,
  to: string | null,
) {
  const points = new Set<string>([from]);
  for (const s of others) {
    if (s.from > from && (to === null || s.from < to)) points.add(s.from);
    if (s.to && s.to > from && (to === null || s.to < to)) points.add(s.to);
  }
  const sorted = [...points].sort();
  const result: { from: string; to: string | null; free: Decimal }[] = [];
  sorted.forEach((start, i) => {
    const end = sorted[i + 1] ?? to;
    const used = others
      .filter((s) => covers(s, start))
      .reduce((sum, s) => sum.plus(s.share), new Decimal(0));
    const free = HUNDRED.minus(used);
    const last = result[result.length - 1];
    if (last && last.free.eq(free)) last.to = end;
    else result.push({ from: start, to: end, free });
  });
  return result;
}

/**
 * Сумма долей одной роли на каждый день — не больше 100 %. Превышение отклоняется с
 * первым интервалом, где его нет места, и доступной там долей («С 25.11 по 01.12 доступно 40 %»).
 */
export function assertShareFits(
  others: readonly ShareSlice[],
  candidate: ShareSlice,
) {
  assertShare(candidate.share);
  const share = new Decimal(candidate.share);
  const bad = freeShares(others, candidate.from, candidate.to).find((r) =>
    r.free.lt(share),
  );
  if (bad)
    throw new DomainError('ASSIGNMENT_SHARE_EXCEEDED', {
      field: 'sharePercent',
      from: bad.from,
      to: bad.to && addDays(bad.to, -1),
      available: Decimal.max(bad.free, 0).toFixed(),
    });
}
