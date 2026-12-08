import type { Prisma } from '@prisma/client';
import { type AccessContext, P } from '../../../access/policy';
import { searchFilter } from '../../../platform/http/page';
import {
  addDays,
  businessDayStart,
} from '../../../platform/time/business-date';
import type { DealFilter } from '../application/sales.types';
import { dealsInScope } from './sales-scope';

/** Каждый фильтр по полю карточки дополнительно требует доступ к этой карточке. */
export function dealListWhere(
  access: AccessContext,
  filter: DealFilter,
): Prisma.DealWhereInput {
  const q = searchFilter(filter.q);
  const cardFilter = !!(
    q ||
    filter.stage ||
    filter.status ||
    filter.clientId ||
    filter.responsibleUserId ||
    filter.directionId ||
    filter.createdFrom ||
    filter.createdTo ||
    filter.newLeads
  );
  return {
    AND: [
      dealsInScope(access, P.DEAL_AMOUNT_READ),
      cardFilter ? dealsInScope(access, P.DEAL_READ) : {},
      {
        title: q,
        stage: filter.stage,
        status: filter.status,
        clientId: filter.clientId,
        responsibleUserId: filter.responsibleUserId,
        createdAt:
          filter.createdFrom || filter.createdTo
            ? {
                gte: filter.createdFrom
                  ? businessDayStart(filter.createdFrom)
                  : undefined,
                lt: filter.createdTo
                  ? businessDayStart(addDays(filter.createdTo, 1))
                  : undefined,
              }
            : undefined,
      },
      filter.newLeads
        ? { directionId: null }
        : filter.directionId
          ? { OR: [{ directionId: filter.directionId }, { directionId: null }] }
          : {},
    ],
  };
}
