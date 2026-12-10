import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory';
import { SalesFacade } from './application/sales.facade';
import { SalesFacadeImpl } from './application/sales.facade.impl';
import { SalesQueries } from './application/sales-queries';
import { ClientsController } from './api/clients.controller';
import { ContactsController } from './api/contacts.controller';
import { DealJournalController } from './api/deal-journal.controller';
import { DealsController } from './api/deals.controller';
import { ProposalsController } from './api/proposals.controller';
import { CalculationsController } from './api/calculations.controller';
import { CalculationStore } from './application/calculation.store';
import { CalculationsService } from './application/calculations.service';
import { PrismaCalculationStore } from './infrastructure/calculation.store';
import { ClientAccess } from './application/client-access';
import { ClientDuplicates } from './application/client-duplicates';
import { ClientsService } from './application/clients.service';
import { ContactsService } from './application/contacts.service';
import { DealRepository } from './application/deal.repository';
import { DealChanges } from './application/deal-changes';
import { DealNotesService } from './application/deal-notes.service';
import { DealsService } from './application/deals.service';
import { SalesMetrics } from './application/sales-metrics';
import { ProposalRepository } from './application/proposal.repository';
import {
  ProposalExport,
  ProposalRenderer,
} from './application/proposal-export';
import { ProposalPublication } from './application/proposal-publication';
import { ProposalPdf } from './infrastructure/proposal-pdf';
import { ProposalPublicationController } from './api/proposal-publication.controller';
import { ProposalsService } from './application/proposals.service';
import { PrismaClientAccess } from './infrastructure/client-access';
import { PrismaDealRepository } from './infrastructure/deal.repository';
import { PrismaProposalRepository } from './infrastructure/proposal.repository';

@Module({
  imports: [DirectoryModule],
  controllers: [
    ClientsController,
    ContactsController,
    DealsController,
    DealJournalController,
    ProposalsController,
    ProposalPublicationController,
    CalculationsController,
  ],
  providers: [
    { provide: SalesFacade, useClass: SalesFacadeImpl },
    SalesQueries,
    ClientsService,
    ClientDuplicates,
    ContactsService,
    DealsService,
    DealNotesService,
    DealChanges,
    SalesMetrics,
    ProposalsService,
    ProposalPublication,
    ProposalExport,
    { provide: ProposalRenderer, useClass: ProposalPdf },
    CalculationsService,
    { provide: CalculationStore, useClass: PrismaCalculationStore },
    { provide: ClientAccess, useClass: PrismaClientAccess },
    { provide: DealRepository, useClass: PrismaDealRepository },
    { provide: ProposalRepository, useClass: PrismaProposalRepository },
  ],
  exports: [SalesFacade],
})
export class SalesModule {}
