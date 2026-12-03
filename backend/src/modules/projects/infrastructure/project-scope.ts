import type { Prisma } from '@prisma/client';
import {
  type AccessContext,
  P,
  type Permission,
  projectsInScope,
  ownProjectAssignment,
} from '../../../access/policy';
export function distributionWhere(
  access: AccessContext,
): Prisma.ProjectWhereInput {
  return {
    AND: [
      projectsInScope(access, P.PROJECT_DISTRIBUTION_READ),
      {
        handedOverAt: { not: null },
        direction: { teamAssignmentMode: 'TEAM_LEADS' },
      },
    ],
  };
}
export function projectWhere(
  access: AccessContext,
  permission: Permission,
): Prisma.ProjectWhereInput {
  if (permission === P.PROJECT_TARGET_ASSIGN)
    return {
      AND: [
        projectsInScope(access, permission),
        {
          handedOverAt: { not: null },
          direction: { teamAssignmentMode: 'TEAM_LEADS' },
        },
      ],
    };
  if (permission === P.PROJECT_LINK_READ || permission === P.PROJECT_SCOPE_READ)
    return anyProjectWhere(
      projectsInScope(access, permission),
      distributionWhere(access),
    );
  return projectsInScope(access, permission);
}
export function scopeItemsWhere(
  access: AccessContext,
): Prisma.ProjectScopeItemWhereInput {
  if (!Object.keys(projectsInScope(access, P.PROJECT_SCOPE_ALL_READ)).length)
    return {};
  return {
    OR: [
      {
        project: {
          OR: [
            projectsInScope(access, P.PROJECT_SCOPE_ALL_READ),
            distributionWhere(access),
          ],
        },
      },
      {
        AND: [
          { project: projectsInScope(access, P.PROJECT_SCOPE_READ) },
          {
            assignments: { some: { assignment: ownProjectAssignment(access) } },
          },
        ],
      },
    ],
  };
}

/** Внутри OR Prisma отбрасывает {}, поэтому неограниченную область возвращаем сразу. */
export function anyProjectWhere(
  ...conditions: Prisma.ProjectWhereInput[]
): Prisma.ProjectWhereInput {
  return conditions.some((where) => Object.keys(where).length === 0)
    ? {}
    : { OR: conditions };
}
