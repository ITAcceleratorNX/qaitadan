import { Role } from './roles';
import type { TestApp } from './app';
import { type ApiClient, dataOf } from './http';
import {
  projectActor,
  signedProject,
  assignProject,
  allocate,
} from './projects';
export interface WorkTaskView {
  id: string;
  version: number;
  status: string;
  type: string;
  title: string;
  projectId: string | null;
  dealId: string | null;
  assignerUserId: string;
  assigneeEmployeeId: string;
  plannedVolume: string | null;
  workUnitId: string | null;
  assignmentId: string | null;
  context: { type: string; id: string; title: string; linked: boolean };
  acceptance: { id: string; acceptedVolume: string } | null;
}
export interface AcceptanceView {
  id: string;
  taskId: string;
  acceptedVolume: string;
  employeeId: string;
  workUnitId: string | null;
  submissionId: string;
  assignmentId: string | null;
  paymentTermId: string | null;
}
export interface SubmissionView {
  id: string;
  seqNo: number;
  quantity: string;
  result: string | null;
  links: string[];
  items: { position: number; durationSeconds: number | null }[];
}
export interface EventView {
  id: string;
  version: number;
  status: string;
  approvedById: string | null;
  participants: {
    id: string;
    userId: string | null;
    employeeId: string | null;
    contactId: string | null;
    name?: string | null;
  }[];
}
export async function workFixture(
  t: TestApp,
  ops: ApiClient,
  accountant: ApiClient,
) {
  const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
  const worker = await projectActor(t, Role.PERFORMER);
  const { project } = await signedProject(t, ops, accountant, {
    responsibleUserId: owner.user.id,
  });
  await assignProject(ops, project.id, owner);
  const assignment = await assignProject(ops, project.id, worker);
  const item = project.latestPeriod.items[0];
  if (!item) throw new Error('No scope item');
  await allocate(ops, project.id, item.id, assignment.id, '2').then((r) => {
    expect(r.status).toBe(200);
  });
  return { owner, worker, project, assignment, item };
}
export type WorkFixture = Awaited<ReturnType<typeof workFixture>>;
export async function workTask(f: WorkFixture, title = 'Точная работа') {
  return dataOf<WorkTaskView>(
    await f.owner.api
      .post('/tasks', {
        title,
        projectId: f.project.id,
        projectPeriodId: f.project.latestPeriod.id,
        scopeItemId: f.item.id,
        assigneeEmployeeId: f.worker.employee.id,
        plannedVolume: '1.125',
      })
      .expect(201),
  );
}
/** Тело сдачи: описание и количество (у учитываемой задачи по умолчанию — её план). */
export function submission(task: WorkTaskView, quantity?: string) {
  return {
    result: 'Готово, ссылки в описании',
    ...(task.workUnitId
      ? { quantity: quantity ?? task.plannedVolume ?? '1' }
      : {}),
  };
}
export async function submitTask(
  api: ApiClient,
  task: WorkTaskView,
  quantity?: string,
) {
  const started = dataOf<WorkTaskView>(
    await api
      .post(`/tasks/${task.id}/start`, { version: task.version })
      .expect(200),
  );
  return dataOf<WorkTaskView>(
    await api
      .post(`/tasks/${task.id}/submit`, {
        version: started.version,
        ...submission(task, quantity),
      })
      .expect(200),
  );
}
