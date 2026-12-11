// Публичный API модуля (§4.2 плана): другие модули импортируют только отсюда.
export { DocumentsModule } from './documents.module';

export {
  DocumentsFacade,
  type DocumentDeal,
} from './application/documents.facade';
export {
  ContractSignedHook,
  type ContractSignedSignal,
} from './application/contract-signed-hook';
export type {
  AwaitingLaunch,
  ContractRecord,
  ContractSnapshot,
  VersionRecord,
} from './application/contracts.types';
export { ReturnDealDto } from './api/dto/contract.dto';
export {
  presentDeal as presentReturnedDeal,
  SalesDealResponse as ReturnedDealResponse,
} from '../sales';

// Область договоров — для сводной аналитики (reporting).
export { contractsInScope } from './infrastructure/contract-scope';
