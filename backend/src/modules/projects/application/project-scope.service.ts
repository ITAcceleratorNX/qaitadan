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
import type { ScopeLink } from './project.types';
import { TaskVolumeReader } from './task-volume.reader';
import { assertAllocationCovers } from '../domain/volume-balance';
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
        const result = await this.allocation.execute(id, link);
        await this.audit.recordChange({
          entityType: 'ProjectScopeItemAssignment',
          entityId: `${link.scopeItemId}:${link.assignmentId}`,
          before: result.before,
          after: result.after,
        });
        return result.after;
      },
    );
  }
}
