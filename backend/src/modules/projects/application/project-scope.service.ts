import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import {
  assertOpenProject,
  assertTeamLeadTarget,
} from '../domain/project-policy';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';
import { ScopeAllocationRepository } from './scope-allocation.repository';
import type { ScopeHandover, ScopeLink } from './project.types';
import { TaskVolumeReader } from './task-volume.reader';
import {
  assertAllocationCovers,
  planAfterHandover,
} from '../domain/volume-balance';
@Injectable()
export class ProjectScopeService {
  constructor(
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly allocation: ScopeAllocationRepository,
    private readonly audit: AuditWriter,
    private readonly volumes: TaskVolumeReader,
  ) {}
  assign(
    access: AccessContext,
    id: string,
    version: number,
    link: ScopeLink,
    targetOnly = false,
  ) {
    const permission = targetOnly
      ? P.PROJECT_TARGET_ASSIGN
      : P.PROJECT_SCOPE_ASSIGN;
    return this.locks.withProject(
      access,
      id,
      permission,
      version,
      async (project) => {
        assertOpenProject(project.status);
        if (targetOnly) {
          const assignment = await this.projects.assignment(
            access,
            link.assignmentId,
            permission,
          );
          assertTeamLeadTarget(
            project.rules,
            project.handedOverAt,
            assignment.roleCode,
            assignment.managerUserId === access.userId,
          );
        }
        // Под блокировкой проекта: задачи проекта сейчас не меняются (ADR-28 D2)
        assertAllocationCovers(
          await this.volumes.figures(link.scopeItemId, link.assignmentId),
          link.plannedVolume ?? null,
        );
        return this.link(id, link);
      },
    );
  }

  /**
   * Замена исполнителя: выбранный остаток плана переходит новому участнику. Принятое и
   * незакрытые задачи остаются у прежнего. Вызывается в транзакции замены, под её
   * блокировкой проекта: задачи и приёмки проекта сейчас не меняются.
   */
  async handOver(
    projectId: string,
    fromId: string,
    toId: string,
    items: readonly ScopeHandover[],
  ) {
    for (const { scopeItemId, plannedVolume } of items) {
      const figures = await this.volumes.figures(scopeItemId, fromId);
      const own = { scopeItemId, assignmentId: fromId };
      const rest = {
        ...own,
        plannedVolume: planAfterHandover(figures, plannedVolume),
      };
      await this.allocation.release(rest);
      await this.record({ ...own, plannedVolume: figures.allocated }, rest);
      await this.link(projectId, {
        scopeItemId,
        assignmentId: toId,
        plannedVolume,
      });
    }
  }

  private async link(projectId: string, link: ScopeLink) {
    const { before, after } = await this.allocation.execute(projectId, link);
    await this.record(before, after);
    return after;
  }

  private record(before: ScopeLink | null, after: ScopeLink) {
    return this.audit.recordChange({
      entityType: 'ProjectScopeItemAssignment',
      entityId: `${after.scopeItemId}:${after.assignmentId}`,
      before,
      after,
    });
  }
}
