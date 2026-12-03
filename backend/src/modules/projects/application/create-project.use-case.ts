import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DocumentsFacade } from '../../documents';
import { assertProjectSource } from '../domain/project-policy';
import { ProjectBootstrap } from './project-bootstrap';
import { AssignmentConversion } from './assignment-conversion';
import { ProjectMetrics } from './project-metrics';
import { ProjectRepository } from './project.repository';
import type { CreateProject } from './project.types';
@Injectable()
export class CreateProjectUseCase {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly docs: DocumentsFacade,
    private readonly bootstrap: ProjectBootstrap,
    private readonly conversion: AssignmentConversion,
    private readonly projects: ProjectRepository,
    private readonly metrics: ProjectMetrics,
  ) {}
  async execute(access: AccessContext, dealId: string, fields: CreateProject) {
    const created = await this.txHost.withTransaction(async () => {
      const deal = await this.docs.claimDeal(access, dealId, P.PROJECT_CREATE);
      const contract = await this.docs.signedContract(
        access,
        dealId,
        P.PROJECT_CREATE,
      );
      assertProjectSource(deal, contract);
      const project = await this.bootstrap.execute(
        access,
        deal,
        contract,
        fields,
      );
      await this.conversion.convert(access, project);
      return this.projects.get(access, project.id, P.PROJECT_CREATE);
    });
    this.metrics.projectCreated();
    return created;
  }
}
