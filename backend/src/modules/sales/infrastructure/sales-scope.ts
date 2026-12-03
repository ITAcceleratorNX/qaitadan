import type { Prisma } from '@prisma/client';
import {
  type AccessContext,
  P,
  type Permission,
  scopeWhere,
  projectsInScope,
} from '../../../access/policy';

export function dealsInScope(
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
/**
 * Направление и ответственный проверяются на одной и той же сделке: два независимых
 * some дали бы доступ к клиенту через чужую сделку другого направления (Т10).
 * ASSIGNED подключается в PR-5 вместе с направлением и действующими назначениями проекта.
 */
export function clientsInScope(
  access: AccessContext,
  permission: Permission,
): Prisma.ClientWhereInput {
  if (access.scopesFor(permission).has('ALL')) return {};
  const ownDraft = access.scopesFor(permission).has('RESPONSIBLE')
    ? { createdById: access.userId, deals: { none: {} } }
    : { id: { in: [] } };
  return {
    OR: [
      { deals: { some: dealsInScope(access, permission) } },
      { projects: { some: projectsInScope(access, permission) } },
      ownDraft,
    ],
  };
}
export async function assertClientLink(
  db: Pick<Prisma.TransactionClient, 'client'>,
  access: AccessContext,
  id: string,
): Promise<boolean> {
  return (
    (await db.client.count({
      where: { AND: [{ id }, clientsInScope(access, P.CLIENT_WRITE)] },
    })) > 0
  );
}
