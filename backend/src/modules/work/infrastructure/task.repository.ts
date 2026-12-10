import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { TaskRepository } from '../application/task.repository';
import type {
  NewTask,
  TaskRecord,
  TaskFilter,
  TaskMutation,
  SubmitTask,
  SubmissionRecord,
} from '../application/task.types';
import type { TaskStatus } from '../domain/task-policy';
import type { WorkParent } from '../application/work-parent';
import { TaskReader } from './task-reader';
import { TaskWriter } from './task-writer';
@Injectable()
export class PrismaTaskRepository extends TaskRepository {
  constructor(
    private readonly reader: TaskReader,
    private readonly writer: TaskWriter,
  ) {
    super();
  }
  get(access: AccessContext, id: string) {
    return this.reader.get(access, id);
  }
  list(access: AccessContext, query: TaskFilter) {
    return this.reader.list(access, query);
  }
  history(id: string, limit: number, after?: string) {
    return this.reader.history(id, limit, after);
  }
  create(access: AccessContext, parent: WorkParent, fields: NewTask) {
    return this.writer.create(access, parent, fields);
  }
  change(
    access: AccessContext,
    id: string,
    version: number,
    fields: TaskMutation,
  ) {
    return this.writer.change(access, id, version, fields);
  }
  recordStatus(
    task: TaskRecord,
    from: TaskStatus | null,
    user: string,
    at: Date,
    comment?: string | null,
    submissionId?: string | null,
  ) {
    return this.writer.recordStatus(
      task,
      from,
      user,
      at,
      comment,
      submissionId,
    );
  }
  submit(
    task: TaskRecord,
    actor: string,
    cmd: SubmitTask,
    quantity: string,
    at: Date,
  ) {
    return this.writer.submit(task, actor, cmd, quantity, at);
  }
  latestSubmission(taskId: string) {
    return this.writer.latestSubmission(taskId);
  }
  submissions(taskId: string) {
    return this.reader.submissions(taskId);
  }
  comments(taskId: string) {
    return this.reader.comments(taskId);
  }
  names(userIds: readonly string[], employeeIds: readonly string[]) {
    return this.reader.names(userIds, employeeIds);
  }
  addComment(taskId: string, authorId: string, body: string) {
    return this.reader.addComment(taskId, authorId, body);
  }
  accept(
    task: TaskRecord,
    actor: string,
    submission: SubmissionRecord,
    paymentTermId: string | null,
    at: Date,
    comment?: string | null,
  ) {
    return this.writer.accept(
      task,
      actor,
      submission,
      paymentTermId,
      at,
      comment,
    );
  }
}
