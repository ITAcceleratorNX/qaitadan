import { Injectable } from '@nestjs/common';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import type {
  AssignmentRecord,
  PeriodRecord,
  ProjectRecord,
} from './project.types';
@Injectable()
export class ProjectAudit {
  constructor(private readonly audit: AuditWriter) {}
  head(before: ProjectRecord | null, after: ProjectRecord) {
    return this.audit.recordChange({
      entityType: 'Project',
      entityId: after.id,
      before: before && headState(before),
      after: headState(after),
    });
  }
  period(before: PeriodRecord | null, after: PeriodRecord) {
    return this.audit.recordChange({
      entityType: 'ProjectPeriod',
      entityId: after.id,
      before,
      after,
    });
  }
  assignment(before: AssignmentRecord | null, after: AssignmentRecord) {
    return this.audit.recordChange({
      entityType: 'ProjectAssignment',
      entityId: after.id,
      before: before && assignmentState(before),
      after: assignmentState(after),
    });
  }
}
function headState(row: ProjectRecord) {
  return {
    name: row.name,
    description: row.description,
    dealId: row.dealId,
    directionId: row.directionId,
    clientId: row.clientId,
    contractId: row.contractId,
    responsibleUserId: row.responsibleUserId,
    complexityLevelId: row.complexityLevelId,
    status: row.status,
    handedOverAt: row.handedOverAt,
    startDate: row.startDate,
    endDate: row.endDate,
    launchedAt: row.launchedAt,
    closedAt: row.closedAt,
  };
}
function assignmentState(row: AssignmentRecord) {
  return {
    id: row.id,
    projectId: row.projectId,
    dealId: row.dealId,
    employeeId: row.employeeId,
    projectRoleId: row.projectRoleId,
    stage: row.stage,
    validFrom: row.validFrom,
    validTo: row.validTo,
    endReason: row.endReason,
    replacedByAssignmentId: row.replacedByAssignmentId,
    sourceAssignmentId: row.sourceAssignmentId,
    assignedById: row.assignedById,
  };
}
