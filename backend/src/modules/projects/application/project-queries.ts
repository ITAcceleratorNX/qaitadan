import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import type { PageRequest } from '../../../platform/http/page';
import { ProjectRepository } from './project.repository';
import type { ProjectFilter } from './project.types';
@Injectable()
export class ProjectQueries {
  constructor(private readonly projects: ProjectRepository) {}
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
