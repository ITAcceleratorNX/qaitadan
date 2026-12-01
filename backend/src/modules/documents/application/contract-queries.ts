import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import type { PageRequest } from '../../../platform/http/page';
import { SalesFacade } from '../../sales';
import { ContractRepository } from './contract.repository';
import type { ContractFilter } from './contracts.types';

@Injectable()
export class ContractQueries {
  constructor(
    private readonly contracts: ContractRepository,
    private readonly sales: SalesFacade,
  ) {}
  list(access: AccessContext, filter: ContractFilter) {
    return this.contracts.list(access, filter);
  }
  get(access: AccessContext, id: string) {
    return this.contracts.get(access, id, P.CONTRACT_SCOPE_READ);
  }
  version(access: AccessContext, id: string) {
    return this.contracts.getVersion(access, id, P.CONTRACT_SCOPE_READ);
  }
  versions(access: AccessContext, id: string, page: PageRequest) {
    return this.contracts.versions(access, id, page);
  }
  approvals(access: AccessContext, id: string, page: PageRequest) {
    return this.contracts.approvals(access, id, page);
  }
  documents(access: AccessContext, page: PageRequest) {
    return this.contracts.documents(access, page);
  }
  async forDeal(access: AccessContext, id: string, page: PageRequest) {
    await this.sales.readDeal(access, id, P.CONTRACT_READ);
    return this.contracts.list(access, { ...page, dealId: id });
  }
}
