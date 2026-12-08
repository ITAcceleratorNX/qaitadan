import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { ClientAccess } from '../application/client-access';
import type { ClientSummary } from '../application/sales.types';
import { clientInclude } from '../application/client-record';
import { clientsInScope, dealsInScope } from './sales-scope';

@Injectable()
export class PrismaClientAccess extends ClientAccess {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  where(access: AccessContext, permission: Permission) {
    return clientsInScope(access, permission);
  }
  async summaries(access: AccessContext, ids: readonly string[]) {
    const db = this.txHost.tx;
    const where = {
      AND: [
        { clientId: { in: [...ids] } },
        dealsInScope(access, P.DEAL_AMOUNT_READ),
      ],
    };
    const [deals, contacts] = await Promise.all([
      db.deal.groupBy({ by: ['clientId', 'status'], where, _count: true }),
      db.clientContact.findMany({
        where: {
          clientId: { in: [...ids] },
          isPrimary: true,
          isActive: true,
          anonymizedAt: null,
        },
        select: { clientId: true, fullName: true, phone: true, email: true },
      }),
    ]);
    const result = new Map<string, ClientSummary>(
      ids.map((id) => {
        const own = deals.filter((row) => row.clientId === id);
        const contact = contacts.find((row) => row.clientId === id);
        return [
          id,
          {
            deals: own.reduce((sum, row) => sum + row._count, 0),
            openDeals: own.find((row) => row.status === 'OPEN')?._count ?? 0,
            primaryContact: contact
              ? {
                  fullName: contact.fullName,
                  phone: contact.phone,
                  email: contact.email,
                }
              : null,
          },
        ];
      }),
    );
    return result;
  }
  async get(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.client.findFirst({
      where: { AND: [{ id }, this.where(access, permission)] },
      include: clientInclude(access),
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return row;
  }
}
