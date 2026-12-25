import type { Prisma } from '@prisma/client';
import type { DatabaseClient } from '../../../platform/records';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import type { Allocation } from '../domain/scope-allocation';

/** Позиция со всеми распределениями — основа проверки остатка и его показа. */
export const SCOPE_SPAN_SELECT = {
  id: true,
  plannedVolume: true,
  workUnitId: true,
  period: { select: { startsOn: true, endsOn: true } },
  assignments: {
    select: {
      assignmentId: true,
      plannedVolume: true,
      assignment: { select: { validFrom: true, validTo: true } },
    },
  },
} satisfies Prisma.ProjectScopeItemSelect;
type SpanItem = Prisma.ProjectScopeItemGetPayload<{
  select: typeof SCOPE_SPAN_SELECT;
}>;
export type ScopeSpan = Allocation & { readonly assignmentId: string };

/** Сроки и объёмы распределений; принятое — по назначению, одним запросом на страницу. */
export async function scopeSpans(
  db: DatabaseClient,
  items: readonly SpanItem[],
): Promise<Map<string, ScopeSpan[]>> {
  const accepted = await db.taskAcceptance.groupBy({
    by: ['scopeItemId', 'assignmentId'],
    where: { scopeItemId: { in: items.map(({ id }) => id) } },
    _sum: { acceptedVolume: true },
  });
  const key = (item: string | null, assignment: string | null) =>
    `${item}:${assignment}`;
  const volumes = new Map(
    accepted.map((row) => [
      key(row.scopeItemId, row.assignmentId),
      row._sum.acceptedVolume?.toString() ?? '0',
    ]),
  );
  return new Map(
    items.map((item) => [
      item.id,
      item.assignments.map(({ assignmentId, plannedVolume, assignment }) => ({
        assignmentId,
        validFrom: utcToBusinessDate(assignment.validFrom),
        validTo: assignment.validTo && utcToBusinessDate(assignment.validTo),
        volume: plannedVolume?.toString() ?? null,
        accepted: volumes.get(key(item.id, assignmentId)) ?? '0',
      })),
    ]),
  );
}

export const scopePeriod = ({ period }: SpanItem) => ({
  startsOn: utcToBusinessDate(period.startsOn),
  endsOn: utcToBusinessDate(period.endsOn),
});
