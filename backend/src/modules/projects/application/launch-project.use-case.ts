import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { DocumentsFacade } from '../../documents';
import { assessLaunchReadiness } from '../domain/launch-readiness';
import { assertProjectSource } from '../domain/project-policy';
import { ProjectBootstrap } from './project-bootstrap';
import { ProjectMetrics } from './project-metrics';
import { ProjectRepository } from './project.repository';
import type { CreateProject } from './project.types';

/**
 * Запуск проекта из подписанного основного договора (ADR-27, D1): по заданию подписания
 * (`ContractLaunchProcessor`) и вручную — «Повторить запуск» опер. директора с недостающими
 * данными. Кандидаты из подбора остаются кандидатами до утверждения состава (D3).
 */
@Injectable()
export class LaunchProjectUseCase {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly docs: DocumentsFacade,
    private readonly bootstrap: ProjectBootstrap,
    private readonly projects: ProjectRepository,
    private readonly metrics: ProjectMetrics,
  ) {}
  /**
   * Запуск: проблемы данных — ошибка `PROJECT_LAUNCH_BLOCKED` с их списком. Задание
   * подписания, если оно есть, закрывается тем же проектом.
   */
  async execute(access: AccessContext, dealId: string, fields: CreateProject) {
    const created = await this.txHost.withTransaction(async () => {
      if (await this.projects.idForDeal(dealId))
        throw new DomainError('PROJECT_ALREADY_EXISTS_FOR_DEAL');
      const project = await this.launch(access, dealId, fields);
      await this.closeLaunchJob(dealId, project.id, project.contractId);
      return project;
    });
    this.metrics.projectCreated();
    return created;
  }
  private async closeLaunchJob(
    dealId: string,
    projectId: string,
    contractId: string | null,
  ) {
    await this.txHost.tx.contractLaunch.updateMany({
      where: { dealId, state: { not: 'SUCCEEDED' } },
      data: { state: 'SUCCEEDED', projectId, errorCode: null },
    });
    if (contractId)
      await this.txHost.tx.projectLaunchEvent.upsert({
        where: { dealId },
        create: { dealId, projectId, contractId },
        update: {},
      });
  }
  private async launch(
    access: AccessContext,
    dealId: string,
    fields: CreateProject,
  ) {
    const deal = await this.docs.claimDeal(access, dealId, P.PROJECT_CREATE);
    // Под блокировкой сделки: параллельный запуск уже мог создать проект
    if (await this.projects.idForDeal(dealId))
      throw new DomainError('PROJECT_ALREADY_EXISTS_FOR_DEAL');
    const contract = await this.docs.signedContract(
      access,
      dealId,
      P.PROJECT_CREATE,
    );
    assertProjectSource(deal, contract);
    if (contract.currentVersion) {
      const problems = assessLaunchReadiness(
        { signedOn: contract.signedOn, version: contract.currentVersion },
        fields,
      );
      if (problems.length > 0)
        throw new DomainError('PROJECT_LAUNCH_BLOCKED', { problems });
    }
    const project = await this.bootstrap.execute(
      access,
      deal,
      contract,
      fields,
    );
    return this.projects.get(access, project.id, P.PROJECT_CREATE);
  }
}
