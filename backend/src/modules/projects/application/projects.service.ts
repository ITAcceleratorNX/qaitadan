import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { ProjectDirectory } from '../../directory';
import {
  assertOpenProject,
  assertStatusChange,
  type ProjectStatus,
} from '../domain/project-policy';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';
import { ProjectAudit } from './project-audit';
import { ProjectLifecycle, lifecycleFacts } from './project-lifecycle';
import type { ComplexityFields, ProjectFields } from './project.types';
@Injectable()
export class ProjectsService {
  constructor(
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly directory: ProjectDirectory,
    private readonly audit: ProjectAudit,
    private readonly lifecycle: ProjectLifecycle,
    private readonly clock: Clock,
  ) {}
  update(
    access: AccessContext,
    id: string,
    version: number,
    fields: ProjectFields,
  ) {
    return this.locks.withProject(
      access,
      id,
      P.PROJECT_WRITE,
      version,
      async (before) => {
        assertOpenProject(before.status);
        if (
          fields.responsibleUserId &&
          fields.responsibleUserId !== before.responsibleUserId
        )
          await this.directory.responsible(
            fields.responsibleUserId,
            before.directionId,
            before.rules.ownerRoleCode,
          );
        await this.projects.update(access.userId, id, fields);
        // Ответственный может оказаться последним условием подготовки
        await this.lifecycle.advance(
          access.userId,
          await this.projects.get(access, id, P.PROJECT_WRITE),
        );
        const after = await this.projects.get(access, id, P.PROJECT_WRITE);
        await this.audit.head(before, after);
        return after;
      },
    );
  }
  /** Оценка сложности с комментарием; null — «Не определена». История — в журнале. */
  complexity(
    access: AccessContext,
    id: string,
    version: number,
    fields: ComplexityFields,
  ) {
    return this.locks.withProject(
      access,
      id,
      P.PROJECT_WRITE,
      version,
      async (before) => {
        assertOpenProject(before.status);
        const level = fields.complexityLevelId;
        if (level)
          await this.directory.complexityLevel(level, before.directionId);
        const comment = fields.comment?.trim() ? fields.comment.trim() : null;
        await this.projects.update(access.userId, id, {
          complexityLevelId: level,
          complexityComment: level ? comment : null,
          complexityAssessedAt: level ? this.clock.now() : null,
          complexityAssessedById: level ? access.userId : null,
        });
        const after = await this.projects.get(access, id, P.PROJECT_WRITE);
        await this.audit.head(before, after);
        return after;
      },
    );
  }
  status(
    access: AccessContext,
    id: string,
    version: number,
    status: ProjectStatus,
  ) {
    return this.locks.withProject(
      access,
      id,
      P.PROJECT_WRITE,
      version,
      async (before) => {
        assertStatusChange(before.status, status, lifecycleFacts(before));
        await this.projects.update(access.userId, id, {
          status,
          ...(status === 'ACTIVE' && !before.launchedAt
            ? { launchedAt: this.clock.now() }
            : {}),
          ...(['COMPLETED', 'TERMINATED'].includes(status)
            ? { closedAt: this.clock.now() }
            : {}),
        });
        const after = await this.projects.get(access, id, P.PROJECT_WRITE);
        await this.audit.head(before, after);
        return after;
      },
    );
  }
  handover(access: AccessContext, id: string, version: number) {
    return this.locks.withProject(
      access,
      id,
      P.PROJECT_HANDOVER,
      version,
      async (before) => {
        assertOpenProject(before.status);
        if (before.rules.teamAssignmentMode !== 'TEAM_LEADS')
          throw new DomainError('PROJECT_DISTRIBUTION_FORBIDDEN');
        if (!before.handedOverAt)
          await this.projects.update(access.userId, id, {
            handedOverAt: this.clock.now(),
          });
        const after = await this.projects.get(access, id, P.PROJECT_HANDOVER);
        await this.audit.head(before, after);
        return after;
      },
    );
  }
}
