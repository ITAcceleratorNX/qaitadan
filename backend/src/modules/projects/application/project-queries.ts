import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import type { PageRequest } from '../../../platform/http/page';
import { ProjectDirectory } from '../../directory';
import { PaymentTermPins, type PinnedPaymentTerm } from '../../finance';
import { ProjectRepository } from './project.repository';
import type { ProjectFilter } from './project.types';
@Injectable()
export class ProjectQueries {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly terms: PaymentTermPins,
    private readonly directory: ProjectDirectory,
  ) {}
  /** Кого опер. директор может выбрать ответственным: проверка та же, что при сохранении. */
  async responsibleCandidates(access: AccessContext, id: string) {
    const project = await this.projects.get(access, id, P.PROJECT_WRITE);
    return this.directory.responsibleCandidates(
      project.directionId,
      project.rules.ownerRoleCode,
    );
  }
  /**
   * Команда проекта. Условия оплаты добавляются только при compensation.read во всём
   * направлении проекта (ADR-27 D5): без права ставки нет ни в ответе, ни в кэше клиента.
   */
  async team(access: AccessContext, projectId: string, page: PageRequest) {
    const project = await this.projects.get(access, projectId, P.TEAM_READ);
    const rows = await this.projects.assignments(access, projectId, null, page);
    const terms: ReadonlyMap<string, PinnedPaymentTerm> | null = access.allows(
      P.COMPENSATION_READ,
      project.directionId,
      {},
    )
      ? await this.terms.summaries(
          rows.items.flatMap((row) =>
            row.paymentTermId ? [row.paymentTermId] : [],
          ),
        )
      : null;
    return { ...rows, terms };
  }
  /** Варианты фильтра «Ответственный» реестра: только из видимых проектов. */
  responsibles(access: AccessContext) {
    return this.projects.responsibles(access);
  }
  list(access: AccessContext, filter: ProjectFilter) {
    return this.projects.list(access, filter);
  }
  get(access: AccessContext, id: string) {
    return this.projects.get(access, id, P.PROJECT_LINK_READ);
  }
  periods(access: AccessContext, id: string, page: PageRequest) {
    return this.projects.periods(access, id, page);
  }
  async period(access: AccessContext, id: string) {
    const period = await this.projects.period(access, id, P.PROJECT_SCOPE_READ);
    return {
      period,
      project: await this.projects.get(
        access,
        period.projectId,
        P.PROJECT_SCOPE_READ,
      ),
    };
  }
  scopeItems(
    access: AccessContext,
    id: string,
    page: PageRequest,
    periodId?: string,
  ) {
    return this.projects.scopeItems(access, id, page, periodId);
  }
  assignments(
    access: AccessContext,
    projectId: string | null,
    dealId: string | null,
    page: PageRequest,
  ) {
    return this.projects.assignments(access, projectId, dealId, page);
  }
}
