import { type AccessContext, P, type Permission } from '../../../access/policy';
import type { ClientRecord } from '../application/client-record';

function allowsClient(
  access: AccessContext,
  row: ClientRecord,
  permission: Permission,
): boolean {
  if (access.scopesFor(permission).has('ALL')) return true;
  if (
    row.projects?.some((p) =>
      access.allows(permission, p.directionId, { ASSIGNED: true }),
    )
  )
    return true;
  if (row._count.deals === 0)
    return access.allows(permission, null, {
      RESPONSIBLE: row.createdById === access.userId,
    });
  return row.deals.some((deal) =>
    access.allows(permission, deal.directionId, {
      RESPONSIBLE: deal.responsibleUserId === access.userId,
    }),
  );
}
export function presentClient(access: AccessContext, row: ClientRecord) {
  const minimal = { id: row.id, name: row.name };
  const full = allowsClient(access, row, P.CLIENT_READ);
  const requisites = allowsClient(access, row, P.CLIENT_REQUISITES_READ);
  return {
    ...minimal,
    ...(full || requisites
      ? {
          type: row.type,
          legalName: row.legalName,
          binIin: row.binIin,
          requisites: row.requisites,
        }
      : {}),
    ...(full
      ? {
          notes: row.notes,
          isActive: row.isActive,
          version: row.version,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        }
      : {}),
    ...(row.summary
      ? {
          deals: row.summary.deals,
          openDeals: row.summary.openDeals,
          ...(full ? { primaryContact: row.summary.primaryContact } : {}),
        }
      : {}),
  };
}
