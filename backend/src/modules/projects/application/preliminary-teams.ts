import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import type { PageRequest } from '../../../platform/http/page';
import { SalesFacade } from '../../sales';
import { ProjectRepository } from './project.repository';

/**
 * «Подбор команды» в разделе «Проекты» (ТЗ проектов §3, этап 1.8): открытые сделки на
 * согласовании договора и сколько кандидатов по каждой уже подобрано.
 */
@Injectable()
export class PreliminaryTeams {
  constructor(
    private readonly sales: SalesFacade,
    private readonly projects: ProjectRepository,
  ) {}
  async list(access: AccessContext, page: PageRequest) {
    const deals = await this.sales.awaitingTeam(
      access,
      P.PRELIMINARY_TEAM_READ,
      page,
    );
    const counts = await this.projects.preliminaryCounts(
      deals.items.map((deal) => deal.id),
    );
    return {
      ...deals,
      items: deals.items.map((deal) => ({
        dealId: deal.id,
        dealNumber: deal.number,
        dealTitle: deal.title,
        clientId: deal.clientId,
        directionId: deal.directionId,
        candidates: counts.get(deal.id) ?? 0,
      })),
    };
  }
}
