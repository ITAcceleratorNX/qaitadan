import type { Prisma } from '@prisma/client';
import {
  type AccessContext,
  type Permission,
  scopeWhere,
} from '../../../access/policy';

export function contractDealsInScope(
  access: AccessContext,
  permission: Permission,
): Prisma.DealWhereInput {
  return scopeWhere<Prisma.DealWhereInput>(access, permission, {
    direction: (ids) => ({
      OR: [{ directionId: { in: ids } }, { directionId: null }],
    }),
    scopes: { RESPONSIBLE: ({ userId }) => ({ responsibleUserId: userId }) },
  });
}
export function contractsInScope(
  access: AccessContext,
  permission: Permission,
): Prisma.ContractWhereInput {
  return { deal: contractDealsInScope(access, permission) };
}
