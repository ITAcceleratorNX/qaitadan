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
  async convert(access: AccessContext, project: ProjectRecord) {
    const today = requestDate(access);
    for (const before of await this.projects.preliminary(project.dealId)) {
      await this.projects.claimAssignment(before.id, before.version);
      if (before.validTo && before.validTo <= today) {
        await this.close(before, before.validTo, 'COMPLETED');
        continue;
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
    }
  }
  async remove(access: AccessContext, dealId: string) {
    for (const before of await this.projects.preliminary(dealId)) {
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
