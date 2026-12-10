import type { AccessContext } from '../../../access/policy';
import type { Page } from '../../../platform/http/page';
import type { WorkParent } from './work-parent';
import type { TaskStatus } from '../domain/task-policy';
import type {
  NewTask,
  TaskRecord,
  TaskFilter,
  TaskMutation,
  TaskHistory,
  AcceptanceRecord,
  SubmitTask,
  SubmissionRecord,
} from './task.types';
export abstract class TaskRepository {
  abstract get(access: AccessContext, id: string): Promise<TaskRecord>;
  abstract list(
    access: AccessContext,
    query: TaskFilter,
  ): Promise<Page<TaskRecord>>;
  abstract create(
    access: AccessContext,
    parent: WorkParent,
    fields: NewTask,
  ): Promise<TaskRecord>;
  abstract change(
    access: AccessContext,
    id: string,
    version: number,
    fields: TaskMutation,
  ): Promise<TaskRecord>;
  abstract history(
    id: string,
    limit: number,
    after?: string,
  ): Promise<{ items: TaskHistory[]; nextCursor: string | null }>;
  abstract recordStatus(
    task: TaskRecord,
    from: TaskStatus | null,
    userId: string,
    at: Date,
    comment?: string | null,
    submissionId?: string | null,
  ): Promise<void>;
  abstract submit(
    task: TaskRecord,
    actor: string,
    cmd: SubmitTask,
    quantity: string,
    at: Date,
  ): Promise<SubmissionRecord>;
  abstract latestSubmission(taskId: string): Promise<SubmissionRecord | null>;
  abstract submissions(taskId: string): Promise<SubmissionRecord[]>;
  abstract accept(
    task: TaskRecord,
    actor: string,
    submission: SubmissionRecord,
    paymentTermId: string | null,
    at: Date,
    comment?: string | null,
  ): Promise<AcceptanceRecord>;
}
