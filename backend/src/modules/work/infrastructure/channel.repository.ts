import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { claimVersion } from '../../../platform/records';
import {
  ChannelRepository,
  type ChannelFields,
} from '../application/channel.repository';
import type { WorkParent } from '../application/work-parent';
import type { ChannelProvider } from '../domain/event-policy';
@Injectable()
export class PrismaChannelRepository extends ChannelRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  list(parent: WorkParent) {
    return this.txHost.tx.communicationChannel.findMany({
      where: {
        projectId: parent.projectId,
        dealId: parent.projectId ? null : parent.dealId,
      },
      orderBy: { provider: 'asc' },
    });
  }
  async put(
    access: AccessContext,
    parent: WorkParent,
    provider: ChannelProvider,
    version: number,
    fields: ChannelFields,
  ) {
    const db = this.txHost.tx;
    const where = {
      projectId: parent.projectId,
      dealId: parent.projectId ? null : parent.dealId,
      provider,
    };
    const before = await db.communicationChannel.findFirst({ where });
    if (!before) {
      if (version !== 0) throw new DomainError('CONCURRENT_MODIFICATION');
      const after = await db.communicationChannel.create({
        data: {
          ...where,
          externalId: fields.externalId,
          url: fields.url,
          createdById: access.userId,
          updatedById: access.userId,
        },
      });
      return { before: null, after };
    }
    await claimVersion(db.communicationChannel, before.id, version);
    const after = await db.communicationChannel.update({
      where: { id: before.id },
      data: {
        externalId: fields.externalId ?? null,
        url: fields.url ?? null,
        updatedById: access.userId,
      },
    });
    return { before, after };
  }
}
