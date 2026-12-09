import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import type { PageRequest } from '../../../platform/http/page';
import { DealRepository } from './deal.repository';
import { ProposalRepository } from './proposal.repository';
import type { DealFilter, DealLabels, DealRecord } from './sales.types';

/** Сценарии чтения: контроллер не получает репозитории и не решает область данных. */
@Injectable()
export class SalesQueries {
  constructor(
    private readonly deals: DealRepository,
    private readonly proposals: ProposalRepository,
  ) {}
  async listDeals(access: AccessContext, filter: DealFilter) {
    const page = await this.deals.list(access, filter);
    return { ...page, items: await this.withLabels(page.items) };
  }
  async getDeal(access: AccessContext, id: string) {
    const [deal] = await this.withLabels([
      await this.deals.get(access, id, P.DEAL_AMOUNT_READ),
    ]);
    return deal as DealRecord & DealLabels;
  }
  /** Подписи нужны списку и карточке; presentDeal покажет их только с полной карточкой. */
  private async withLabels(deals: readonly DealRecord[]) {
    const labels = await this.deals.labels(deals);
    return deals.map((deal) => ({ ...deal, ...labels.get(deal.id) }));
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
