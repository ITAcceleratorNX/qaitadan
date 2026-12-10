import { Injectable } from '@nestjs/common';
import { type AccessContext } from '../../../access/policy';
import { ProjectDirectory } from '../../directory';
import { ProjectRepository } from './project.repository';
import { ProjectAudit } from './project-audit';
import { requestDate } from './project-bootstrap';
import type { AssignmentRecord, ProjectRecord } from './project.types';
@Injectable()
export class AssignmentConversion {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: ProjectDirectory,
    private readonly audit: ProjectAudit,
  ) {}
  /** Все кандидаты сразу становятся составом: прежний путь, до утверждения состава (ADR-27). */
  async convert(access: AccessContext, project: ProjectRecord) {
    for (const before of await this.projects.preliminary(project.dealId))
      await this.accept(access, project, before);
  }
  /**
   * Кандидат из подбора становится подтверждённым участником со ссылкой на источник.
   * Истёкший подбор только закрывается. Возвращает новое назначение или null.
   */
  async accept(
    access: AccessContext,
    project: ProjectRecord,
    before: AssignmentRecord,
  ) {
    const today = requestDate(access);
    await this.projects.claimAssignment(before.id, before.version);
    if (before.validTo && before.validTo <= today) {
      await this.close(before, before.validTo, 'COMPLETED');
      return null;
    }
    await this.directory.assignment(
      before.employeeId,
      before.projectRoleId,
      project.directionId,
    );
    const from = before.validFrom > today ? before.validFrom : today;
    const created = await this.projects.createAssignment(access.userId, {
      projectId: project.id,
      stage: 'CONFIRMED',
      employeeId: before.employeeId,
      projectRoleId: before.projectRoleId,
      validFrom: from,
      validTo: before.validTo,
      sourceAssignmentId: before.id,
    });
    await this.audit.assignment(null, created);
    await this.close(before, from, 'CONVERTED');
    return created;
  }
  /** Кандидат отклонён: подбор закрывается, история остаётся. */
  async reject(access: AccessContext, before: AssignmentRecord) {
    await this.projects.claimAssignment(before.id, before.version);
    const today = requestDate(access);
    const end =
      before.validTo && before.validTo < today
        ? before.validTo
        : before.validFrom > today
          ? before.validFrom
          : today;
    await this.close(before, end, 'REMOVED');
  }
  async remove(access: AccessContext, dealId: string) {
    for (const before of await this.projects.preliminary(dealId))
      await this.reject(access, before);
  }
  private async close(
    before: AssignmentRecord,
    date: string,
    reason: 'COMPLETED' | 'CONVERTED' | 'REMOVED',
  ) {
    const after = await this.projects.closeAssignment(before.id, date, reason);
    await this.audit.assignment(before, after);
  }
}
