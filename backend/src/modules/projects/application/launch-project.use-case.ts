import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  ContractSignedHook,
  type ContractSignedSignal,
  DocumentsFacade,
  type LaunchProblem,
  type ProjectLaunchOutcome,
} from '../../documents';
import { assessLaunchReadiness } from '../domain/launch-readiness';
import { assertProjectSource } from '../domain/project-policy';
import { ProjectBootstrap } from './project-bootstrap';
import { ProjectMetrics } from './project-metrics';
import { ProjectRepository } from './project.repository';
import type { CreateProject } from './project.types';

/**
 * Права запуска по сигналу: подписание — доверенный путь кода, бухгалтеру `project.create`
 * не нужен (ADR-27, D1). Действует только внутри запуска одной сделки, автор в журнале —
 * подписавший договор.
 */
function launchAccess(signer: AccessContext) {
  return new AccessContext(
    signer.userId,
    [
      {
        roleId: 'contract-signed-launch',
        roleName: 'Запуск проекта по подписанию договора',
        // Позиции договора без чтения договора скрыты (ContractVolumes)
        grants: [
          { permission: P.PROJECT_CREATE, scope: 'ALL' },
          { permission: P.CONTRACT_READ, scope: 'ALL' },
        ],
        directionIds: null,
      },
    ],
    null,
    signer.sessionId,
    false,
    signer.businessDate,
  );
}

/**
 * Запуск проекта из подписанного основного договора (ADR-27, D1): по сигналу Documents после
 * подписания и вручную — «Повторить запуск» опер. директора. Кандидаты из подбора остаются
 * кандидатами до утверждения состава (D3).
 */
@Injectable()
export class LaunchProjectUseCase implements OnModuleInit {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly docs: DocumentsFacade,
    private readonly bootstrap: ProjectBootstrap,
    private readonly projects: ProjectRepository,
    private readonly metrics: ProjectMetrics,
    private readonly signed: ContractSignedHook,
  ) {}
  onModuleInit() {
    this.signed.register((access, signal) => this.onSigned(access, signal));
  }
  /** Ручной запуск: проблемы данных — ошибка с их списком. */
  async execute(access: AccessContext, dealId: string, fields: CreateProject) {
    const created = await this.txHost.withTransaction(async () => {
      if (await this.projects.idForDeal(dealId))
        throw new DomainError('PROJECT_ALREADY_EXISTS_FOR_DEAL');
      return this.launch(access, dealId, fields);
    });
    this.metrics.projectCreated();
    return created;
  }
  /** Сигнал подписания: повтор возвращает тот же проект, неполные данные — список проблем. */
  async onSigned(
    signer: AccessContext,
    signal: ContractSignedSignal,
  ): Promise<ProjectLaunchOutcome> {
    const access = launchAccess(signer);
    try {
      const outcome = await this.txHost.withTransaction(async () => {
        const existing = await this.projects.idForDeal(signal.dealId);
        if (existing) return { status: 'EXISTS' as const, projectId: existing };
        const project = await this.launch(access, signal.dealId, {});
        return { status: 'CREATED' as const, projectId: project.id };
      });
      if (outcome.status === 'CREATED') this.metrics.projectCreated();
      return outcome;
    } catch (error) {
      if (
        error instanceof DomainError &&
        error.code === 'PROJECT_LAUNCH_BLOCKED'
      )
        return {
          status: 'BLOCKED',
          problems: (error.details?.problems ?? []) as LaunchProblem[],
        };
      if (error instanceof DomainError)
        return { status: 'BLOCKED', problems: [{ code: error.code }] };
      throw error;
    }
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
