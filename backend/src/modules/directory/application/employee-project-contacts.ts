import {
  type AccessContext,
  P,
  activeAssignmentPeriod,
  projectsInScope,
} from '../../../access/policy';
import type { DatabaseClient } from '../../../platform/records';
/** Один запрос на страницу; действующее участие и направление проверяются на одном проекте. */
export function sharedProjectEmployees(access: AccessContext) {
  return {
    assignments: {
      some: {
        AND: [
          activeAssignmentPeriod(access),
          {
            stage: 'CONFIRMED' as const,
            employee: { isActive: true, anonymizedAt: null },
            project: projectsInScope(access, P.EMPLOYEES_CONTACTS_READ),
          },
        ],
      },
    },
  };
}
export async function projectContactIds(
  db: DatabaseClient,
  access: AccessContext,
  ids: readonly string[],
): Promise<ReadonlySet<string>> {
  if (
    !access.scopesFor(P.EMPLOYEES_CONTACTS_READ).has('ASSIGNED') ||
    !ids.length
  )
    return new Set();
  const rows = await db.employee.findMany({
    where: { AND: [{ id: { in: [...ids] } }, sharedProjectEmployees(access)] },
    select: { id: true },
  });
  return new Set(rows.map((r) => r.id));
}
