import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { WorkParents, type WorkParent } from './work-parent';
import { TaskRepository } from './task.repository';
import type { TaskRecord } from './task.types';
import { DomainError } from '../../../platform/errors/domain-error';

/** Задачу стратсессии меняют только переходы пункта проекта (ADR-28 D8). */
function assertManual(task: TaskRecord) {
  if (task.type === 'STRATEGY_SESSION')
    throw new DomainError('TASK_SYSTEM_MANAGED');
}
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
    assertManual(ref);
    return this.parents.withChild(
      access,
      ref.parent,
      { kind: 'task', id },
      async (parent) => {
        const task = await this.tasks.get(access, id);
        assertManual(task);
        return handler(task, parent);
      },
    );
  }
}
