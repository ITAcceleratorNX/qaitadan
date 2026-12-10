import { ContractVolumes } from './infrastructure/contract-volumes';
import { DocumentsFacade } from './application/documents.facade';
import { DocumentsFacadeImpl } from './application/documents.facade.impl';
import { PrivateFilesModule } from '../../platform/files/private-files.module';
import { DocumentFiles } from './application/document-files';
import { DocumentFilesController } from './api/document-files.controller';
import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory';
import { SalesModule } from '../sales';
import { ContractsController } from './api/contracts.controller';
import { ContractVersionsController } from './api/contract-versions.controller';
import { DocumentsController } from './api/documents.controller';
import { ApproveContractUseCase } from './application/approve-contract.use-case';
import { ContractAudit } from './application/contract-audit';
import { ContractSignedHook } from './application/contract-signed-hook';
import { ContractLocks } from './application/contract-locks';
import { ContractQueries } from './application/contract-queries';
import { ContractRepository } from './application/contract.repository';
import { ContractArtifacts } from './application/contract-artifacts';
import { DocumentTemplates } from './application/document-templates';
import { DocumentWorkflowController } from './api/document-workflow.controller';
import { ContractSnapshots } from './application/contract-snapshots';
import { ContractCommercialTerms } from './application/contract-commercial-terms';
import { ContractVersionsService } from './application/contract-versions.service';
import { ContractsService } from './application/contracts.service';
import { CreateContractUseCase } from './application/create-contract.use-case';
import {
  DocumentCounterRepository,
  DocumentNumbers,
} from './application/document-numbers';
import { ReturnDealUseCase } from './application/return-deal.use-case';
import { ContractReader } from './infrastructure/contract-reader';
import { PrismaContractRepository } from './infrastructure/contract.repository';
import { PrismaDocumentCounters } from './infrastructure/document-counter.repository';

@Module({
  imports: [DirectoryModule, SalesModule, PrivateFilesModule],
  controllers: [
    ContractsController,
    ContractVersionsController,
    DocumentsController,
    DocumentWorkflowController,
    DocumentFilesController,
  ],
  exports: [DocumentsFacade, ContractSignedHook],
  providers: [
    { provide: DocumentsFacade, useClass: DocumentsFacadeImpl },
    ContractLocks,
    DocumentFiles,
    ContractAudit,
    ContractSignedHook,
    ContractQueries,
    ContractSnapshots,
    ContractArtifacts,
    DocumentTemplates,
    ContractCommercialTerms,
    ContractVersionsService,
    ContractsService,
    CreateContractUseCase,
    ApproveContractUseCase,
    ReturnDealUseCase,
    DocumentNumbers,
    ContractReader,
    ContractVolumes,
    { provide: ContractRepository, useClass: PrismaContractRepository },
    { provide: DocumentCounterRepository, useClass: PrismaDocumentCounters },
  ],
})
export class DocumentsModule {}
