import type { BusinessDate } from '../../../platform/time/business-date';

/** Отрезок условий назначения: действует с даты до начала следующего (ADR-35 п. 4). */
export interface TermSegment {
  readonly id: string;
  /** null — с этой даты ставка «Не согласована». */
  readonly paymentTermId: string | null;
  readonly validFrom: BusinessDate;
}
/** Отрезок с концом: первый день без него, как у назначения; null — бессрочно. */
export interface BoundedSegment extends Omit<TermSegment, 'id'> {
  /** null — ставки до первой согласованной: такой отрезок в базе не хранится. */
  readonly id: string | null;
  readonly validTo: BusinessDate | null;
}
export interface Participation {
  readonly validFrom: BusinessDate;
  /** Первый день без участника; null — бессрочно. */
  readonly validTo: BusinessDate | null;
}

/** Всё участие по отрезкам, по порядку и без разрывов. `segments` — по дате начала. */
export function boundedSegments(
  participation: Participation,
  segments: readonly TermSegment[],
): BoundedSegment[] {
  const { validFrom, validTo } = participation;
  const own = segments.filter(
    (segment) => validTo === null || segment.validFrom < validTo,
  );
  const first = own[0];
  const rows =
    first && first.validFrom <= validFrom
      ? own
      : [{ id: null, paymentTermId: null, validFrom }, ...own];
  return rows.map((row, index) => ({
    ...row,
    validTo: rows[index + 1]?.validFrom ?? validTo,
  }));
}

/** Отрезок на дату; вне участия — ближайший: первый до начала, последний после конца. */
export function segmentOn(
  segments: readonly BoundedSegment[],
  date: BusinessDate,
): BoundedSegment | undefined {
  return (
    segments.findLast((segment) => segment.validFrom <= date) ?? segments[0]
  );
}

/** Отрезки, у которых есть хотя бы один день с `from` по `to` включительно. */
export const segmentsWithin = (
  segments: readonly BoundedSegment[],
  from: BusinessDate,
  to: BusinessDate,
): BoundedSegment[] =>
  segments.filter(
    (segment) =>
      segment.validFrom <= to &&
      (segment.validTo === null || segment.validTo > from),
  );
