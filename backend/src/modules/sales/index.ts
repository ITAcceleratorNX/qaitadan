// Публичный API модуля (§4.2 плана): другие модули импортируют только отсюда.
export { SalesModule } from './sales.module';

export { SalesFacade } from './application/sales.facade';
export type {
  DealRecord as SalesDeal,
  ProposalRecord as SalesProposal,
} from './application/sales.types';
// Единое представление сделки для сквозных HTTP-сценариев (подписание/возврат).
export { presentDeal } from './api/deal.presenter';
export { DealResponse as SalesDealResponse } from './api/dto/sales-response.dto';
