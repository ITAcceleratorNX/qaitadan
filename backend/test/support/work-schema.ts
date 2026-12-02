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
