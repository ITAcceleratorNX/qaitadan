import { ContractLaunchService } from './application/contract-launch.service';
import { ContractLaunchProcessor } from './application/contract-launch.processor';
import { ContractLaunchController } from './api/contract-launch.controller';
import { ScopeFacts } from './infrastructure/scope-facts.reader';
import { SalesModule } from '../sales';
import { ProjectWorkFacade } from './application/project-work.facade';
import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory';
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
import { AssignmentConversion } from './application/assignment-conversion';
import { CreateProjectUseCase } from './application/create-project.use-case';
import { ProjectMetrics } from './application/project-metrics';
import { ReturnProjectDealUseCase } from './application/return-project-deal.use-case';
import { ProjectQueries } from './application/project-queries';
import { ProjectsService } from './application/projects.service';
import { ProjectPeriodsService } from './application/project-periods.service';
import { ProlongationSource } from './application/prolongation-source';
import { AssignmentsService } from './application/assignments.service';
import { ProjectScopeService } from './application/project-scope.service';
import { PrismaProjectRepository } from './infrastructure/project.repository';
import { ProjectReader } from './infrastructure/project-reader';
import { ProjectWriter } from './infrastructure/project-writer';
import { AssignmentReader } from './infrastructure/assignment-reader';
import { AssignmentWriter } from './infrastructure/assignment-writer';
import { ScopeLinkWriter } from './infrastructure/scope-link-writer';
@Module({
  imports: [DirectoryModule, DocumentsModule, SalesModule],
  controllers: [
    ProjectsController,
    ContractLaunchController,
    ProjectPeriodsController,
    ProjectScopeController,
    ProjectAssignmentsController,
    PreliminaryTeamController,
    ReturnDealController,
  ],
  exports: [ProjectWorkFacade],
  providers: [
    ScopeFacts,
    ProjectWorkFacade,
    ProjectLocks,
    ProjectAudit,
    ProjectBootstrap,
    AssignmentConversion,
    CreateProjectUseCase,
    ContractLaunchProcessor,
    ContractLaunchService,
    ProjectMetrics,
    ReturnProjectDealUseCase,
    ProjectQueries,
    ProjectsService,
    ProjectPeriodsService,
    ProlongationSource,
    AssignmentsService,
    ProjectScopeService,
    ProjectReader,
    ProjectWriter,
    AssignmentReader,
    AssignmentWriter,
    { provide: ProjectRepository, useClass: PrismaProjectRepository },
    { provide: ScopeAllocationRepository, useClass: ScopeLinkWriter },
  ],
})
export class ProjectsModule {}
