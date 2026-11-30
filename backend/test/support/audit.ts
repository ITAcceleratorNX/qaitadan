import type { TestApp } from './app';

/** Что менялось в записи, по порядку; создание сюда не входит. */
export async function auditChanges(
  t: TestApp,
  entityType: string,
  entityId: string,
): Promise<unknown[]> {
  const entries = await t.prisma.auditLog.findMany({
    where: { entityType, entityId, action: 'UPDATE' },
    orderBy: { id: 'asc' },
  });
  return entries.map(({ changes }) => changes);
}
