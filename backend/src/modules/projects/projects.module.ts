import { ContractLaunchService } from './application/contract-launch.service';
import { ContractLaunchProcessor } from './application/contract-launch.processor';
import { ContractLaunchController } from './api/contract-launch.controller';
import { ScopeFacts } from './infrastructure/scope-facts.reader';
import { TaskVolumes } from './infrastructure/task-volumes';
import { TaskVolumeReader } from './application/task-volume.reader';
import { SalesModule } from '../sales';
import { ProjectWorkFacade } from './application/project-work.facade';
import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory';
import { FinanceModule } from '../finance';
import { DocumentsModule } from '../documents';
import { ProjectsController } from './api/projects.controller';
import { ProjectPeriodsController } from './api/project-periods.controller';
import { ProjectScopeController } from './api/project-scope.controller';
import { ProjectAssignmentsController } from './api/project-assignments.controller';
import { PreliminaryTeamController } from './api/preliminary-team.controller';
import { ReturnDealController } from './api/return-deal.controller';
import { ProjectRepository } from './application/project.repository';
import { ScopeAllocationRepository } from './application/scope-allocation.repository';
import { ProjectLocks } from './application/project-locks';
import { ProjectAudit } from './application/project-audit';
import { ProjectBootstrap } from './application/project-bootstrap';
import { AssignmentRateFill } from './application/assignment-rate-fill';
import { AssignmentConversion } from './application/assignment-conversion';
import { LaunchProjectUseCase } from './application/launch-project.use-case';
import { LaunchQueue } from './application/launch-queue';
import { TeamCandidates } from './application/team-candidates';
import { PreliminaryTeams } from './application/preliminary-teams';
import { ProjectMetrics } from './application/project-metrics';
import { ReturnProjectDealUseCase } from './application/return-project-deal.use-case';
import { ProjectQueries } from './application/project-queries';
import { ProjectsService } from './application/projects.service';
import { ProjectPeriodsService } from './application/project-periods.service';
import { ProlongationSource } from './application/prolongation-source';
import { AssignmentTermsService } from './application/assignment-terms.service';
import { AssignmentPayPercentsService } from './application/assignment-pay-percents.service';
import { PayPercentStore } from './application/pay-percent.store';
import { PrismaPayPercentStore } from './infrastructure/pay-percent.store';
import { AssignmentPayPercentsController } from './api/assignment-pay-percents.controller';
import { TeamRequestsService } from './application/team-requests.service';
import { AssignmentsService } from './application/assignments.service';
import { AssignmentShares } from './application/assignment-shares';
import { PeriodFactsService } from './application/period-facts.service';
import { PeriodFactsController } from './api/period-facts.controller';
import { QualityEvaluationsService } from './application/quality-evaluations.service';
import { QualityEvaluationsController } from './api/quality-evaluations.controller';
import { ProjectScopeService } from './application/project-scope.service';
import { PrismaProjectRepository } from './infrastructure/project.repository';
import { ProjectReader } from './infrastructure/project-reader';
import { ProjectWriter } from './infrastructure/project-writer';
import { AssignmentReader } from './infrastructure/assignment-reader';
import { AssignmentWriter } from './infrastructure/assignment-writer';
import { ScopeLinkWriter } from './infrastructure/scope-link-writer';
import { StrategySessions } from './application/strategy-sessions';
import { StrategySessionHook } from './application/strategy-session-hook';
import { ProjectLifecycle } from './application/project-lifecycle';
import { ConfirmTeamUseCase } from './application/confirm-team.use-case';
import { ProjectHistory } from './application/project-history';
import { ProlongationHook } from './application/prolongation-hook';
import { ProlongationsService } from './application/prolongations.service';
import { ProlongationsController } from './api/prolongations.controller';
@Module({
  imports: [DirectoryModule, DocumentsModule, FinanceModule, SalesModule],
  controllers: [
    PeriodFactsController,
    QualityEvaluationsController,
    ProjectsController,
    ContractLaunchController,
    ProjectPeriodsController,
    ProjectScopeController,
    ProjectAssignmentsController,
    AssignmentPayPercentsController,
    PreliminaryTeamController,
    ReturnDealController,
    ProlongationsController,
  ],
  exports: [ProjectWorkFacade, StrategySessionHook, ProlongationHook],
  providers: [
    ScopeFacts,
    { provide: TaskVolumeReader, useClass: TaskVolumes },
    ProjectWorkFacade,
    ProjectLocks,
    ProjectAudit,
    ProjectBootstrap,
    AssignmentConversion,
    AssignmentTermsService,
    AssignmentPayPercentsService,
    AssignmentRateFill,
    LaunchProjectUseCase,
    LaunchQueue,
    TeamCandidates,
    PreliminaryTeams,
    ContractLaunchProcessor,
    ContractLaunchService,
    ProjectMetrics,
    ReturnProjectDealUseCase,
    ProjectQueries,
    ProjectsService,
    ProjectLifecycle,
    StrategySessions,
    StrategySessionHook,
    ProlongationHook,
    ProlongationsService,
    ConfirmTeamUseCase,
    ProjectHistory,
    ProjectPeriodsService,
    ProlongationSource,
    AssignmentsService,
    TeamRequestsService,
    AssignmentShares,
    PeriodFactsService,
    QualityEvaluationsService,
    ProjectScopeService,
    ProjectReader,
    ProjectWriter,
    AssignmentReader,
    AssignmentWriter,
    { provide: ProjectRepository, useClass: PrismaProjectRepository },
    { provide: ScopeAllocationRepository, useClass: ScopeLinkWriter },
    { provide: PayPercentStore, useClass: PrismaPayPercentStore },
  ],
})
export class ProjectsModule {}
