import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, projectsInScope } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DocumentsFacade } from '../../documents';
import { ContractLaunchProcessor } from './contract-launch.processor';
@Injectable()
export class ContractLaunchService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly docs: DocumentsFacade,
    private readonly processor: ContractLaunchProcessor,
    private readonly audit: AuditWriter,
  ) {}
  async status(access: AccessContext, id: string) {
    const job = await this.txHost.tx.contractLaunch.findUnique({
      where: { contractId: id },
    });
    const head = await this.txHost.tx.contract.findUnique({
      where: { id },
      select: { dealId: true },
    });
    if (!head) throw new DomainError('NOT_FOUND');
    const deal = await this.docs.readDeal(access, head.dealId, P.CONTRACT_READ);
    const canRetry =
      access.allows(P.CONTRACT_SIGN, deal.directionId, {}) ||
      access.allows(P.PROJECT_CREATE, deal.directionId, {});
    const visible = job?.projectId
      ? await this.txHost.tx.project.count({
          where: {
            AND: [
              { id: job.projectId },
              projectsInScope(access, P.PROJECT_LINK_READ),
            ],
          },
        })
      : 0;
    return {
      state: job?.state ?? 'NOT_REQUESTED',
      attempts: job?.attempts ?? 0,
      projectId: visible ? (job?.projectId ?? null) : null,
      errorCode: job?.errorCode ?? null,
      canRetry,
    };
  }
  async retry(access: AccessContext, id: string, attempts: number) {
    const status = await this.status(access, id);
    if (!status.canRetry) throw new DomainError('FORBIDDEN');
    await this.txHost.withTransaction(async () => {
      const result = await this.txHost.tx.contractLaunch.updateMany({
        where: {
          contractId: id,
          attempts,
          state: { in: ['FAILED', 'PENDING'] },
        },
        data: { state: 'PENDING', errorCode: null },
      });
      if (!result.count && status.state !== 'SUCCEEDED')
        throw new DomainError('CONCURRENT_MODIFICATION');
      if (result.count)
        await this.audit.record({
          entityType: 'ContractLaunch',
          entityId: id,
          action: 'UPDATE',
          changes: {
            retry: {
              from: null,
              to: { attempts, requestedById: access.userId },
            },
          },
        });
    });
    await this.processor.process(id);
    return this.status(access, id);
  }
}
