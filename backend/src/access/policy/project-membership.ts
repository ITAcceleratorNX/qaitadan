import type { Prisma } from '@prisma/client';
import { businessDateToUtc } from '../../platform/time/business-date';
import type { AccessContext } from './access-context';
import type { Permission } from './permissions';
import { scopeWhere } from './scope-where';

/** Верхняя граница исключается: снятие и замена в один день не оставляют доступа. */
export function activeAssignmentPeriod(
  access: AccessContext,
): Prisma.ProjectAssignmentWhereInput {
  if (!access.businessDate) return { id: { in: [] } };
  const today = businessDateToUtc(access.businessDate);
  return {
    validFrom: { lte: today },
    OR: [{ validTo: null }, { validTo: { gt: today } }],
  };
}
export function ownProjectAssignment(
  access: AccessContext,
): Prisma.ProjectAssignmentWhereInput {
  return access.employeeId
    ? {
        AND: [
          activeAssignmentPeriod(access),
          {
            employeeId: access.employeeId,
            stage: 'CONFIRMED',
            employee: { isActive: true, anonymizedAt: null },
          },
        ],
      }
    : { id: { in: [] } };
}
/** Общая политика участия, не зависит от бизнес-модулей: применима к их read-моделям. */
export function projectsInScope(
  access: AccessContext,
  permission: Permission,
): Prisma.ProjectWhereInput {
  return scopeWhere<Prisma.ProjectWhereInput>(access, permission, {
    direction: (ids) => ({ directionId: { in: ids } }),
    scopes: {
      ASSIGNED: () => ({ assignments: { some: ownProjectAssignment(access) } }),
      RESPONSIBLE: ({ userId }) => ({
        responsibleUserId: userId,
        assignments: { some: ownProjectAssignment(access) },
      }),
    },
  });
}
