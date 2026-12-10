import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { assertOpenProject } from '../domain/project-policy';
import { AssignmentConversion } from './assignment-conversion';
import { ProjectAudit } from './project-audit';
import { ProjectLifecycle } from './project-lifecycle';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';
import type { TeamDecision } from './project.types';

/**
 * Опер. директор утверждает состав (ТЗ проектов §4.2, ADR-27): решение по каждому кандидату
 * из подбора на этапе договора, затем отметка «Состав утверждён». Кандидаты без решения
 * не становятся участниками автоматически.
 */
@Injectable()
export class ConfirmTeamUseCase {
  constructor(
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly conversion: AssignmentConversion,
    private readonly lifecycle: ProjectLifecycle,
    private readonly audit: ProjectAudit,
    private readonly clock: Clock,
  ) {}
  execute(
    access: AccessContext,
    id: string,
    version: number,
    decision: TeamDecision,
  ) {
    return this.locks.withProject(
      access,
      id,
      P.PROJECT_TEAM_WRITE,
      version,
      async (before) => {
        assertOpenProject(before.status);
        const accept = new Set(decision.accept ?? []);
        const reject = new Set(decision.reject ?? []);
        const candidates = await this.projects.preliminary(before.dealId);
        const known = new Set(candidates.map((c) => c.id));
        if (
          [...accept, ...reject].some((c) => !known.has(c)) ||
          [...accept].some((c) => reject.has(c))
        )
          throw new DomainError('NOT_FOUND');
        if (candidates.some((c) => !accept.has(c.id) && !reject.has(c.id)))
          throw new DomainError('PROJECT_TEAM_UNDECIDED');
        for (const candidate of candidates)
          if (accept.has(candidate.id))
            await this.conversion.accept(access, before, candidate);
          else await this.conversion.reject(access, candidate);
        const decided = await this.projects.get(
          access,
          id,
          P.PROJECT_TEAM_WRITE,
        );
        if (decided.team.count === 0)
          throw new DomainError('PROJECT_TEAM_EMPTY');
        if (!decided.teamConfirmedAt)
          await this.projects.update(access.userId, id, {
            teamConfirmedAt: this.clock.now(),
            teamConfirmedById: access.userId,
          });
        await this.lifecycle.advance(
          access.userId,
          await this.projects.get(access, id, P.PROJECT_TEAM_WRITE),
        );
        const after = await this.projects.get(access, id, P.PROJECT_TEAM_WRITE);
        await this.audit.head(before, after);
        return after;
      },
    );
  }
}
