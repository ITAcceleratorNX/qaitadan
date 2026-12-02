import type { PageRequest } from '../../../platform/http/page';
import type { WorkBinding, TaskStatus, TaskType } from '../domain/task-policy';
import type { WorkParent } from './work-parent';
export interface NewTask extends WorkBinding {
  readonly title: string;
  readonly description?: string | null;
  readonly type?: TaskType;
  readonly assigneeEmployeeId: string;
  readonly dueAt?: string | null;
  readonly plannedVolume?: string | null;
  readonly workUnitId?: string | null;
}
export interface TaskFilter extends PageRequest {
  readonly q?: string;
  readonly projectId?: string;
  readonly dealId?: string;
  readonly directionId?: string;
  readonly assigneeEmployeeId?: string;
  readonly status?: TaskStatus;
}
export interface AcceptanceRecord {
  readonly id: string;
  readonly taskId: string;
  readonly acceptedById: string;
  readonly acceptedAt: Date;
  readonly acceptedVolume: string;
  readonly workUnitId: string | null;
  readonly scopeItemId: string | null;
  readonly employeeId: string;
  readonly projectPeriodId: string | null;
  readonly comment: string | null;
}
export interface TaskRecord {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly type: TaskType;
  readonly status: TaskStatus;
  readonly dealId: string | null;
  readonly projectId: string | null;
  readonly projectPeriodId: string | null;
  readonly scopeItemId: string | null;
  readonly assignerUserId: string;
  readonly assigneeEmployeeId: string;
  readonly assignerName: string;
  readonly assigneeName: string;
  readonly workUnitId: string | null;
  readonly plannedVolume: string | null;
  readonly dueAt: Date | null;
  readonly submittedAt: Date | null;
  readonly acceptedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly cancelReason: string | null;
  readonly deletedAt: Date | null;
  readonly deletedById: string | null;
  readonly createdById: string;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly parent: WorkParent;
  readonly acceptance: AcceptanceRecord | null;
}
export interface TaskMutation {
  readonly status?: TaskStatus;
  readonly submittedAt?: Date;
  readonly acceptedAt?: Date;
  readonly cancelledAt?: Date;
  readonly cancelReason?: string;
  readonly deletedAt?: Date;
  readonly deletedById?: string;
  readonly assignerUserId?: string;
}
export interface AcceptTask {
  readonly version: number;
  readonly acceptedVolume?: string;
  readonly comment?: string | null;
}
export interface TaskHistory {
  readonly seqNo: number;
  readonly id: string;
  readonly taskId: string;
  readonly fromStatus: TaskStatus | null;
  readonly toStatus: TaskStatus;
  readonly changedById: string;
  readonly changedAt: Date;
  readonly comment: string | null;
}
