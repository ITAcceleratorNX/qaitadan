import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import type { PageRequest } from '../../../platform/http/page';
import { DealRepository } from './deal.repository';
import { ProposalRepository } from './proposal.repository';
import type { DealFilter } from './sales.types';

/** Сценарии чтения: контроллер не получает репозитории и не решает область данных. */
@Injectable()
export class SalesQueries {
  constructor(
    private readonly deals: DealRepository,
    private readonly proposals: ProposalRepository,
  ) {}
  listDeals(access: AccessContext, filter: DealFilter) {
    return this.deals.list(access, filter);
  }
  getDeal(access: AccessContext, id: string) {
    return this.deals.get(access, id, P.DEAL_AMOUNT_READ);
  }
  history(access: AccessContext, id: string, after?: string) {
    return this.deals.history(access, id, after);
  }
  getProposal(access: AccessContext, id: string) {
    return this.proposals.get(access, id);
  }
  async listProposals(
    access: AccessContext,
    dealId: string,
    page: PageRequest,
  ) {
    await this.deals.get(access, dealId, P.DEAL_READ);
    return this.proposals.list(dealId, page);
  }
}
