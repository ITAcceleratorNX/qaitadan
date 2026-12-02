import type { PageRequest } from '../../../platform/http/page';
import type { ProjectRules } from '../../directory';
import type {
  ProjectStatus,
  AssignmentEnd,
  PeriodDates,
} from '../domain/project-policy';
export interface ProjectFields {
  readonly name?: string;
  readonly description?: string | null;
  readonly responsibleUserId?: string | null;
  readonly complexityLevelId?: string | null;
}
export interface CreateProject extends ProjectFields {
  readonly startsOn?: string;
  readonly endsOn?: string;
}
export interface ProjectFilter extends PageRequest {
  readonly q?: string;
  readonly directionId?: string;
  readonly status?: ProjectStatus;
}
export interface ProjectRecord {
  readonly id: string;
  readonly clientId: string;
  readonly clientName: string;
  readonly dealId: string;
  readonly directionId: string;
  readonly contractId: string | null;
  readonly name: string;
  readonly code: string | null;
  readonly description: string | null;
  readonly status: ProjectStatus;
  readonly responsibleUserId: string | null;
  readonly complexityLevelId: string | null;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly handedOverAt: Date | null;
  readonly launchedAt: Date | null;
  readonly closedAt: Date | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly assigned: boolean;
  readonly rules: ProjectRules;
  readonly latestPeriod: PeriodRecord | null;
}
export interface ScopeItemRecord {
  readonly completedVolume: string;
  readonly id: string;
  readonly projectId: string;
  readonly projectPeriodId: string;
  readonly contractItemId: string | null;
  readonly serviceId: string | null;
  readonly packageId: string | null;
  readonly nameSnapshot: string;
  readonly billingType: 'MONTHLY' | 'ONE_TIME';
  readonly workUnitId: string | null;
  readonly plannedVolume: string | null;
  readonly ownVolume?: string | null;
  readonly quantity: string;
  readonly unitPrice: string;
  readonly totalPrice: string;
}
export interface PeriodRecord extends PeriodDates {
  readonly id: string;
  readonly projectId: string;
  readonly dealId: string;
  readonly seqNo: number;
  readonly prolongationDueOn: string;
  readonly contractVersionId: string | null;
  readonly status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
  readonly prolongationResult:
    'PENDING' | 'EXTENDED' | 'NOT_EXTENDED' | 'NOT_APPLICABLE';
  readonly refusalReasonId: string | null;
  readonly refusalComment: string | null;
  readonly decidedById: string | null;
  readonly decidedAt: Date | null;
  readonly previousPeriodId: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly periodLength: number | null;
  readonly periodUnit: 'MONTH' | 'DAY' | null;
  readonly currency: string;
  readonly fxRate: string | null;
  readonly fxRateDate: string | null;
  readonly items: readonly ScopeItemRecord[];
  readonly allocations: readonly ScopeLink[];
}
export interface AssignmentRecord {
  readonly id: string;
  readonly projectId: string | null;
  readonly dealId: string | null;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly managerUserId: string | null;
  readonly projectRoleId: string;
  readonly roleCode: string;
  readonly roleName: string;
  readonly stage: 'PRELIMINARY' | 'CONFIRMED';
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly endReason: AssignmentEnd | null;
  readonly replacedByAssignmentId: string | null;
  readonly sourceAssignmentId: string | null;
  readonly assignedById: string | null;
  readonly version: number;
}
export interface AssignmentFields {
  readonly employeeId: string;
  readonly projectRoleId: string;
  readonly validFrom?: string;
  readonly validTo?: string | null;
}
export interface NewAssignment extends AssignmentFields {
  readonly stage: 'PRELIMINARY' | 'CONFIRMED';
  readonly projectId?: string;
  readonly dealId?: string;
  readonly validFrom: string;
  readonly sourceAssignmentId?: string;
}
export interface ProlongationFields {
  readonly result: 'EXTENDED' | 'NOT_EXTENDED' | 'NOT_APPLICABLE';
  readonly refusalReasonId?: string | null;
  readonly comment?: string | null;
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly contractVersionId?: string;
}
export interface ScopeLink {
  readonly scopeItemId: string;
  readonly assignmentId: string;
  readonly plannedVolume?: string | null;
}
