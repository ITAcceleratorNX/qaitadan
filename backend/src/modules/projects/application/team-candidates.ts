import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { ProjectDirectory } from '../../directory';
import { assertOpenProject } from '../domain/project-policy';
import { requestDate } from './project-bootstrap';
import { ProjectRepository } from './project.repository';

/**
 * Доступные специалисты для роли в проекте (ТЗ проектов §4.2, ADR-27 D3): кто подходит,
 * где он уже занят и, при праве workload.read, его норматив. Норматив — ориентир, а не запрет:
 * фактической загрузки и автоматического подбора нет.
 */
@Injectable()
export class TeamCandidates {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: ProjectDirectory,
  ) {}
  async list(
    access: AccessContext,
    projectId: string,
    projectRoleId: string,
    page: PageRequest,
    targetOnly = false,
  ) {
    const project = await this.projects.get(
      access,
      projectId,
      targetOnly ? P.PROJECT_TARGET_ASSIGN : P.PROJECT_TEAM_WRITE,
    );
    assertOpenProject(project.status);
    // Тимлид выбирает только из своей команды (D4)
    const all = await this.directory.candidates(
      project.directionId,
      projectRoleId,
      targetOnly ? access.userId : undefined,
    );
    const { skip, take } = pageWindow(page);
    const candidates = all.slice(skip, skip + take);
    const loads = await this.projects.loads(
      access,
      candidates.map((c) => c.employeeId),
    );
    const date = requestDate(access);
    const items = await Promise.all(
      candidates.map(async (candidate) => {
        const load = loads.get(candidate.employeeId);
        const workload =
          candidate.specializationId &&
          access.allows(P.WORKLOAD_READ, project.directionId, {
            SELF: access.employeeId === candidate.employeeId,
            TEAM: candidate.managerUserId === access.userId,
          })
            ? {
                maxActiveProjects: await this.directory.maxActiveProjects(
                  access,
                  candidate.employeeId,
                  candidate.specializationId,
                  project.directionId,
                  date,
                ),
              }
            : {};
        return {
          employeeId: candidate.employeeId,
          fullName: candidate.fullName,
          category: candidate.category,
          position: candidate.position,
          activeProjects: load?.activeProjects ?? 0,
          visibleProjects: load?.visibleProjects ?? [],
          inProject:
            load?.visibleProjects.some((p) => p.id === projectId) ?? false,
          ...workload,
        };
      }),
    );
    return toPage(items, all.length, page);
  }
}
