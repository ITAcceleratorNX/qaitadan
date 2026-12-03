import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory';
import { SalesFacade } from './application/sales.facade';
import { SalesFacadeImpl } from './application/sales.facade.impl';
import { SalesQueries } from './application/sales-queries';
import { ClientsController } from './api/clients.controller';
import { ContactsController } from './api/contacts.controller';
import { DealsController } from './api/deals.controller';
import { ProposalsController } from './api/proposals.controller';
import { ClientAccess } from './application/client-access';
import { ClientsService } from './application/clients.service';
import { ContactsService } from './application/contacts.service';
import { DealRepository } from './application/deal.repository';
import { DealsService } from './application/deals.service';
import { SalesMetrics } from './application/sales-metrics';
import { ProposalRepository } from './application/proposal.repository';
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
    ProposalsController,
  ],
  providers: [
    { provide: SalesFacade, useClass: SalesFacadeImpl },
    SalesQueries,
    ClientsService,
    ContactsService,
    DealsService,
    SalesMetrics,
    ProposalsService,
    { provide: ClientAccess, useClass: PrismaClientAccess },
    { provide: DealRepository, useClass: PrismaDealRepository },
    { provide: ProposalRepository, useClass: PrismaProposalRepository },
  ],
  exports: [SalesFacade],
})
export class SalesModule {}
