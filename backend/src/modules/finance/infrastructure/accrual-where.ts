import { Prisma } from '@prisma/client';
import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import { businessDateToUtc } from '../../../platform/time/business-date';
import type { AccrualFilter } from '../application/finance-query';

/** Реестр начислений: область доступа, фильтры и поиск — общие для списка, итога, сравнения и выгрузки. */
export const scopedAccruals = (access: AccessContext) =>
  scopeWhere<Prisma.AccrualWhereInput>(access, P.ACCRUAL_READ, {
    direction: (ids) => ({ project: { directionId: { in: ids } } }),
    scopes: {
      SELF: (ctx) => (ctx.employeeId ? { employeeId: ctx.employeeId } : null),
    },
  });
export const ACCRUAL_INCLUDE = {
  project: { select: { directionId: true, name: true } },
  employee: { select: { fullName: true } },
} as const;
export const kzt = (value: Prisma.Decimal | null) =>
  (value ?? new Prisma.Decimal(0)).toFixed(2);
/** Область доступа и фильтры реестра одним условием: страница и итог считают одно и то же. */
export const accrualWhere = (
  access: AccessContext,
  filter: AccrualFilter,
): Prisma.AccrualWhereInput => ({
  AND: [
    scopedAccruals(access),
    {
      employeeId: filter.employeeId,
      projectId: filter.projectId,
      projectPeriodId: filter.projectPeriodId,
      status: filter.status,
      kind: filter.kind,
      accrualMonth: filter.accrualMonth
        ? businessDateToUtc(filter.accrualMonth)
        : undefined,
      project: filter.directionId
        ? { directionId: filter.directionId }
        : undefined,
    },
    // Поиск — только по видимым в реестре полям: сотрудник и проект
    ...(filter.q
      ? [
          {
            OR: [
              {
                employee: {
                  fullName: {
                    contains: filter.q,
                    mode: 'insensitive' as const,
                  },
                },
              },
              {
                project: {
                  name: { contains: filter.q, mode: 'insensitive' as const },
                },
              },
            ],
          },
        ]
      : []),
  ],
});
