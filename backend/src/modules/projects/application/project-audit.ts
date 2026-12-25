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
      before: before && periodState(before),
      after: periodState(after),
    });
  }
  assignment(
    before: AssignmentRecord | null,
    after: AssignmentRecord,
    reason?: string,
  ) {
    return this.audit.recordChange({
      entityType: 'ProjectAssignment',
      entityId: after.id,
      reason,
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
    complexityComment: row.complexityComment,
    complexityAssessedAt: row.complexityAssessedAt,
    complexityAssessedById: row.complexityAssessedById,
    teamConfirmedAt: row.teamConfirmedAt,
    teamConfirmedById: row.teamConfirmedById,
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
    endComment: row.endComment,
    paymentTermId: row.paymentTermId,
    paymentTermFrom: row.termSegments.at(-1)?.validFrom ?? null,
    replacedByAssignmentId: row.replacedByAssignmentId,
    sourceAssignmentId: row.sourceAssignmentId,
    assignedById: row.assignedById,
  };
}

/** Факт выводится из приёмок и имеет собственный аудит, а ownVolume зависит от читателя. */
function periodState(row: PeriodRecord) {
  return {
    ...row,
    items: row.items.map((item) => ({
      id: item.id,
      projectId: item.projectId,
      projectPeriodId: item.projectPeriodId,
      contractItemId: item.contractItemId,
      serviceId: item.serviceId,
      packageId: item.packageId,
      nameSnapshot: item.nameSnapshot,
      billingType: item.billingType,
      workUnitId: item.workUnitId,
      plannedVolume: item.plannedVolume,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
    })),
  };
}
