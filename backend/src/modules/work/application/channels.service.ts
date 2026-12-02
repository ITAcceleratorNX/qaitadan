import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { assertChannel, type ChannelProvider } from '../domain/event-policy';
import type { WorkBinding } from '../domain/task-policy';
import { WorkParents } from './work-parent';
import { ChannelRepository, type ChannelFields } from './channel.repository';
@Injectable()
export class ChannelsService {
  constructor(
    private readonly parents: WorkParents,
    private readonly channels: ChannelRepository,
    private readonly audit: AuditWriter,
  ) {}
  async list(access: AccessContext, binding: WorkBinding) {
    const parent = await this.parents.read(
      access,
      binding,
      binding.projectId ? P.PROJECT_READ : P.DEAL_READ,
    );
    return this.channels.list(parent);
  }
  put(
    access: AccessContext,
    binding: WorkBinding,
    provider: ChannelProvider,
    version: number,
    fields: ChannelFields,
  ) {
    return this.parents.withParent(
      access,
      binding,
      binding.projectId ? P.PROJECT_WRITE : P.DEAL_WRITE,
      async (parent) => {
        if (
          !parent.projectId &&
          (parent.status !== 'OPEN' || parent.stage === 'CONTRACT_APPROVAL')
        )
          throw new DomainError('WORK_SOURCE_CLOSED');
        if (
          parent.projectId &&
          ['COMPLETED', 'TERMINATED'].includes(parent.status)
        )
          throw new DomainError('PROJECT_CLOSED');
        assertChannel(fields);
        const { before, after } = await this.channels.put(
          access,
          parent,
          provider,
          version,
          fields,
        );
        await this.audit.recordChange({
          entityType: 'CommunicationChannel',
          entityId: after.id,
          before,
          after,
        });
        return after;
      },
    );
  }
}
