import type { AccessContext } from '../../../access/policy';
import type { WorkDirectory } from '../../directory';
import { assertTaskExecutor } from '../domain/task-assignment-policy';
import type { TaskRecord } from './task.types';

/** Начать, сдать и приложить файл может только действующий исполнитель своей задачи. */
export async function assertOwnTask(
  directory: WorkDirectory,
  access: AccessContext,
  task: TaskRecord,
) {
  const recipient = await directory.employee(
    access,
    task.assigneeEmployeeId,
    task.projectId,
  );
  assertTaskExecutor(
    recipient.userId === access.userId && access.employeeId === recipient.id,
    recipient.active,
    recipient.projectMember,
    recipient.hadMembership,
  );
}
