import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { TaskRepository } from './task.repository';

/**
 * Комментарии задачи (ADR-28 D6): пишет любой, кто видит задачу; строки только
 * добавляются, статус задачи не меняется.
 */
@Injectable()
export class TaskCommentsService {
  constructor(private readonly tasks: TaskRepository) {}
  async list(access: AccessContext, taskId: string) {
    await this.tasks.get(access, taskId);
    return this.tasks.comments(taskId);
  }
  async add(access: AccessContext, taskId: string, body: string) {
    await this.tasks.get(access, taskId);
    return this.tasks.addComment(taskId, access.userId, body);
  }
}
