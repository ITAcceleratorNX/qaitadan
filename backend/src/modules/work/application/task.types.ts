import type { PageRequest } from '../../../platform/http/page';
import type {
  WorkBinding,
  TaskStatus,
  TaskType,
  SubmissionInput,
} from '../domain/task-policy';
import type { WorkParent } from './work-parent';
export interface NewTask extends WorkBinding {
  readonly title: string;
  readonly description?: string | null;
  readonly type?: TaskType;
  readonly assigneeEmployeeId: string;
  /** Назначение исполнителя; без него выбирается единственное с распределением позиции. */
  readonly assignmentId?: string | null;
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
  /** `me` — задачи, где я исполнитель или постановщик. */
  readonly assignee?: 'me';
  readonly assigner?: 'me';
  readonly statuses?: readonly TaskStatus[];
  readonly periodId?: string;
  readonly scopeItemId?: string;
  readonly dueFrom?: string;
  readonly dueTo?: string;
  /** Срок прошёл, а работа ещё у исполнителя: назначена, в работе или на доработке. */
  readonly overdue?: boolean;
  readonly sort?: TaskSort;
}
export const TASK_SORTS = [
  'dueAt',
  '-dueAt',
  'createdAt',
  '-createdAt',
  'updatedAt',
  '-updatedAt',
] as const;
export type TaskSort = (typeof TASK_SORTS)[number];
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
  readonly submissionId: string;
  readonly assignmentId: string | null;
  readonly paymentTermId: string | null;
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
  readonly assignmentId: string | null;
  readonly assignerName: string;
  readonly assigneeName: string;
  /** У исполнителя есть учётная запись: без неё версию вносит постановщик (В5) */
  readonly assigneeHasAccount: boolean;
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
  readonly title?: string;
  readonly description?: string | null;
  readonly dueAt?: Date | null;
  readonly plannedVolume?: string | null;
  readonly assigneeEmployeeId?: string;
  readonly assignmentId?: string | null;
  readonly status?: TaskStatus;
  readonly submittedAt?: Date;
  readonly acceptedAt?: Date;
  readonly cancelledAt?: Date;
  readonly cancelReason?: string;
  readonly deletedAt?: Date;
  readonly deletedById?: string;
  readonly assignerUserId?: string;
}
/** Правка постановщиком (ADR-28 D6): только эти поля и только у открытой задачи. */
export interface EditTask {
  readonly version: number;
  readonly title?: string;
  readonly description?: string | null;
  readonly dueAt?: string | null;
  readonly plannedVolume?: string | null;
}
export interface AcceptTask {
  readonly version: number;
  readonly comment?: string | null;
}
export interface SubmissionItemInput {
  readonly title?: string | null;
  readonly link?: string | null;
  readonly durationSeconds?: number | null;
}
/** Сдача версии результата: объём и ролики (ADR-28 D3). */
export interface SubmitTask extends SubmissionInput {
  readonly version: number;
  readonly links?: readonly string[];
  readonly items?: readonly SubmissionItemInput[];
  readonly fileIds?: readonly string[];
  /** Сдача постановщиком за исполнителя без учётной записи: основание (В5) */
  readonly onBehalfReason?: string;
}
export interface CommentRecord {
  readonly id: string;
  readonly taskId: string;
  readonly authorId: string;
  readonly authorName: string;
  readonly body: string;
  readonly createdAt: Date;
}
export interface SubmissionRecord {
  readonly id: string;
  readonly taskId: string;
  readonly seqNo: number;
  readonly employeeId: string;
  readonly submittedById: string;
  readonly submittedAt: Date;
  readonly result: string | null;
  readonly links: readonly string[];
  readonly quantity: string;
  /** Основание, если версию внёс постановщик за исполнителя без учётной записи (В5) */
  readonly onBehalfReason: string | null;
  readonly items: readonly {
    readonly position: number;
    readonly title: string | null;
    readonly link: string | null;
    readonly durationSeconds: number | null;
  }[];
  readonly files: readonly {
    readonly id: string;
    readonly fileName: string;
    readonly mimeType: string | null;
    readonly sizeBytes: number | null;
  }[];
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
  readonly submissionId: string | null;
}
