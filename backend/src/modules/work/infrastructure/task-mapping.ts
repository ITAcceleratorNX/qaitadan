import { mapWorkParent } from './work-parent';
import { Prisma } from '@prisma/client';
import {
  type AccessContext,
  ownProjectAssignment,
} from '../../../access/policy';
import type { TaskRecord, AcceptanceRecord } from '../application/task.types';
export function taskInclude(access: AccessContext) {
  return {
    assignee: { select: { fullName: true } },
    assigner: { select: { fullName: true } },
    acceptance: true,
    deal: {
      select: {
        id: true,
        title: true,
        clientId: true,
        directionId: true,
        status: true,
      },
    },
    project: {
      select: {
        id: true,
        dealId: true,
        clientId: true,
        directionId: true,
        name: true,
        status: true,
        direction: { select: { requiresStrategySession: true } },
        assignments: {
          where: ownProjectAssignment(access),
          select: { projectRole: { select: { code: true } } },
        },
      },
    },
  } as const;
}
export function mapAcceptance(
  row: Prisma.TaskAcceptanceGetPayload<object>,
): AcceptanceRecord {
  return { ...row, acceptedVolume: row.acceptedVolume.toString() };
}
export function mapTask(
  row: Prisma.TaskGetPayload<{ include: ReturnType<typeof taskInclude> }>,
): TaskRecord {
  const parent = mapWorkParent(row.project, row.deal);
  return {
    ...row,
    assigneeName: row.assignee.fullName,
    assignerName: row.assigner.fullName,
    parent,
    acceptance: row.acceptance && mapAcceptance(row.acceptance),
    plannedVolume: row.plannedVolume?.toString() ?? null,
  };
}
