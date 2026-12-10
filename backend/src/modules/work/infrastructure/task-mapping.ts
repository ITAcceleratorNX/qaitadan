import { mapWorkParent } from './work-parent';
import { Prisma } from '@prisma/client';
import {
  type AccessContext,
  ownProjectAssignment,
} from '../../../access/policy';
import type {
  TaskRecord,
  AcceptanceRecord,
  SubmissionRecord,
} from '../application/task.types';
export function taskInclude(access: AccessContext) {
  return {
    assignee: { select: { fullName: true, userId: true } },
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
    assigneeHasAccount: row.assignee.userId !== null,
    assignerName: row.assigner.fullName,
    parent,
    acceptance: row.acceptance && mapAcceptance(row.acceptance),
    plannedVolume: row.plannedVolume?.toString() ?? null,
  };
}
export const submissionInclude = {
  items: { orderBy: { position: 'asc' } },
  files: {
    select: {
      document: {
        select: { id: true, fileName: true, mimeType: true, sizeBytes: true },
      },
    },
  },
} as const;
export function mapSubmission(
  row: Prisma.TaskSubmissionGetPayload<{ include: typeof submissionInclude }>,
): SubmissionRecord {
  return {
    id: row.id,
    taskId: row.taskId,
    seqNo: row.seqNo,
    employeeId: row.employeeId,
    submittedById: row.submittedById,
    submittedAt: row.submittedAt,
    result: row.result,
    links: row.links,
    quantity: row.quantity.toString(),
    onBehalfReason: row.onBehalfReason,
    items: row.items.map(({ position, title, link, durationSeconds }) => ({
      position,
      title,
      link,
      durationSeconds,
    })),
    files: row.files.map(({ document }) => document),
  };
}
export function mapComment(row: {
  id: string;
  taskId: string;
  authorId: string;
  body: string;
  createdAt: Date;
  author: { fullName: string };
}) {
  return {
    id: row.id,
    taskId: row.taskId,
    authorId: row.authorId,
    authorName: row.author.fullName,
    body: row.body,
    createdAt: row.createdAt,
  };
}
