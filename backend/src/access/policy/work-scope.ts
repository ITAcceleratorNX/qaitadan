import type { Prisma } from '@prisma/client';
import { P } from './permissions';
import type { AccessContext } from './access-context';
import { scopeWhere } from './scope-where';
import { ownProjectAssignment } from './project-membership';

function participantTask(access: AccessContext): Prisma.TaskWhereInput {
  return {
    OR: [
      { assignerUserId: access.userId },
      {
        assigneeEmployeeId:
          access.employeeId ?? '00000000-0000-0000-0000-000000000000',
      },
    ],
  };
}
/** Личная задача не открывает родителя; направление ограничивает только проектную область. */
export function tasksInScope(access: AccessContext): Prisma.TaskWhereInput {
  const project = scopeWhere<Prisma.TaskWhereInput>(access, P.TASK_READ, {
    direction: (ids) => ({
      OR: [
        { project: { directionId: { in: ids } } },
        { deal: { directionId: { in: ids } } },
      ],
    }),
    scopes: {
      ASSIGNED: () => ({
        project: { assignments: { some: ownProjectAssignment(access) } },
      }),
      PARTICIPANT: () => participantTask(access),
    },
  });
  const deal = scopeWhere<Prisma.TaskWhereInput>(access, P.DEAL_TASK_READ, {
    direction: (ids) => ({ deal: { directionId: { in: ids } } }),
    scopes: { PARTICIPANT: () => participantTask(access) },
  });
  return {
    AND: [
      { deletedAt: null },
      {
        OR: [
          { AND: [{ projectId: { not: null } }, project] },
          { AND: [{ dealId: { not: null } }, deal] },
        ],
      },
    ],
  };
}
export function eventsInScope(access: AccessContext): Prisma.EventWhereInput {
  return scopeWhere<Prisma.EventWhereInput>(access, P.EVENT_READ, {
    direction: (ids) => ({
      OR: [
        { project: { directionId: { in: ids } } },
        { deal: { directionId: { in: ids } } },
      ],
    }),
    scopes: {
      ASSIGNED: () => ({
        project: { assignments: { some: ownProjectAssignment(access) } },
      }),
      PARTICIPANT: () => ({
        participants: {
          some: {
            OR: [
              { userId: access.userId },
              {
                employeeId:
                  access.employeeId ?? '00000000-0000-0000-0000-000000000000',
              },
            ],
          },
        },
      }),
    },
  });
}
export type WorkAnchor = {
  readonly kind: 'task' | 'event';
  readonly id: string;
};
/** Авторизация родительской блокировки по дочерней записи, включая личную область. */
export function workDealsInScope(
  access: AccessContext,
  anchor: WorkAnchor,
): Prisma.DealWhereInput {
  if (anchor.kind === 'task') {
    const child = { AND: [{ id: anchor.id }, tasksInScope(access)] };
    return {
      OR: [
        { workTasks: { some: child } },
        { projects: { some: { workTasks: { some: child } } } },
      ],
    };
  }
  const child = { AND: [{ id: anchor.id }, eventsInScope(access)] };
  return {
    OR: [
      { workEvents: { some: child } },
      { projects: { some: { workEvents: { some: child } } } },
    ],
  };
}
