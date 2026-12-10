import { DomainError } from '../../../platform/errors/domain-error';
import type { Prisma } from '@prisma/client';
import { type AccessContext, eventsInScope } from '../../../access/policy';
import { searchFilter } from '../../../platform/http/page';
import type { EventFilter } from '../application/event.types';
export function eventQuery(
  access: AccessContext,
  query: EventFilter,
): Prisma.EventWhereInput {
  if (query.from && query.to && Date.parse(query.from) >= Date.parse(query.to))
    throw new DomainError('EVENT_DATES_INVALID');
  return {
    AND: [
      eventsInScope(access),
      {
        projectId: query.projectId,
        taskId: query.taskId,
        status: query.status,
        title: searchFilter(query.q),
      },
      query.directionId
        ? {
            OR: [
              { project: { directionId: query.directionId } },
              { deal: { directionId: query.directionId } },
            ],
          }
        : {},
      query.participant === 'me'
        ? {
            participants: {
              some: {
                OR: [
                  { userId: access.userId },
                  ...(access.employeeId
                    ? [{ employeeId: access.employeeId }]
                    : []),
                ],
              },
            },
          }
        : {},
      query.to ? { startsAt: { lt: new Date(query.to) } } : {},
      query.from
        ? {
            OR: [
              { startsAt: { gte: new Date(query.from) } },
              { endsAt: { gt: new Date(query.from) } },
            ],
          }
        : {},
    ],
  };
}
