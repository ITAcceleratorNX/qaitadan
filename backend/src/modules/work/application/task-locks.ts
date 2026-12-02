import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { WorkParents, type WorkParent } from './work-parent';
import { TaskRepository } from './task.repository';
import type { TaskRecord } from './task.types';
@Injectable()
export class TaskLocks {
  constructor(
    private readonly parents: WorkParents,
    private readonly tasks: TaskRepository,
  ) {}
  async run<T>(
    access: AccessContext,
    id: string,
    handler: (task: TaskRecord, parent: WorkParent) => Promise<T>,
  ) {
    const ref = await this.tasks.get(access, id);
    return this.parents.withChild(
      access,
      ref.parent,
      { kind: 'task', id },
      async (parent) => handler(await this.tasks.get(access, id), parent),
    );
  }
}
