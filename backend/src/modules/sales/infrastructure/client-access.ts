import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext, Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { ClientAccess } from '../application/client-access';
import { clientInclude } from '../application/client-record';
import { clientsInScope } from './sales-scope';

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
  async get(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.client.findFirst({
      where: { AND: [{ id }, this.where(access, permission)] },
      include: clientInclude(access),
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return row;
  }
}
