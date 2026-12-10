import { PrismaClient } from '@prisma/client';
import { createSnapshotProject } from './factories';
export async function schemaWorkFixture(db: PrismaClient) {
  const f = await createSnapshotProject(db);
  if (!f.project.createdById) throw new Error('No author');
  const period = await db.projectPeriod.findFirstOrThrow({
    where: { projectId: f.project.id },
  });
  const item = await db.projectScopeItem.findFirstOrThrow({
    where: { projectId: f.project.id },
  });
  const unit = await db.workUnit.findFirstOrThrow();
  return { ...f, period, item, unit, author: f.project.createdById };
}
/** Сдаёт задачу IN_PROGRESS на проверку новой версией результата, как это делает приложение. */
export async function submitTask(
  db: PrismaClient,
  task: { id: string; assigneeEmployeeId: string },
  actor: string,
  quantity: string,
  at = new Date(),
) {
  return db.$transaction(async (tx) => {
    await tx.task.update({
      where: { id: task.id },
      data: { status: 'ON_REVIEW', submittedAt: at },
    });
    const last = await tx.taskSubmission.count({ where: { taskId: task.id } });
    return tx.taskSubmission.create({
      data: {
        taskId: task.id,
        seqNo: last + 1,
        employeeId: task.assigneeEmployeeId,
        submittedById: actor,
        submittedAt: at,
        result: 'Готово',
        quantity,
      },
    });
  });
}
