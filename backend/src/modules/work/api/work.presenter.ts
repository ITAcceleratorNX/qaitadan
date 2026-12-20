import { addDays, toBusinessDate } from '../../../platform/time/business-date';
import type {
  TaskRecord,
  AcceptanceRecord,
  SubmissionRecord,
} from '../application/task.types';
import type { EventRecord } from '../application/event.types';
import type { ChannelRecord } from '../application/channel.repository';
import type { WorkParent } from '../application/work-parent';
import { type AccessContext, P } from '../../../access/policy';
export function presentAcceptance(row: AcceptanceRecord) {
  return {
    id: row.id,
    taskId: row.taskId,
    acceptedById: row.acceptedById,
    acceptedAt: row.acceptedAt,
    acceptedVolume: row.acceptedVolume,
    workUnitId: row.workUnitId,
    scopeItemId: row.scopeItemId,
    employeeId: row.employeeId,
    projectPeriodId: row.projectPeriodId,
    submissionId: row.submissionId,
    assignmentId: row.assignmentId,
    paymentTermId: row.paymentTermId,
    comment: row.comment,
  };
}
export function presentSubmission(row: SubmissionRecord) {
  return {
    id: row.id,
    taskId: row.taskId,
    seqNo: row.seqNo,
    employeeId: row.employeeId,
    submittedById: row.submittedById,
    onBehalfReason: row.onBehalfReason,
    submittedAt: row.submittedAt,
    result: row.result,
    links: row.links,
    quantity: row.quantity,
    items: row.items,
    files: row.files,
  };
}
/**
 * Можно ли открыть карточку проекта записи: ссылку на него интерфейс показывает только
 * тогда. Задачу и событие видно участнику и без доступа к самому проекту, а «только
 * ссылка для учёта» (project.link.read) карточку не открывает.
 */
function projectLinked(access: AccessContext, parent: WorkParent) {
  const matches = { ASSIGNED: parent.actorMember };
  return (
    !!parent.projectId &&
    (access.allows(P.PROJECT_READ, parent.directionId, matches) ||
      access.allows(P.PROJECT_SCOPE_READ, parent.directionId, matches))
  );
}
export function presentTask(access: AccessContext, row: TaskRecord) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    type: row.type,
    status: row.status,
    projectId: row.projectId,
    dealId: row.dealId,
    projectPeriodId: row.projectPeriodId,
    scopeItemId: row.scopeItemId,
    assignerUserId: row.assignerUserId,
    assignerName: row.assignerName,
    assigneeEmployeeId: row.assigneeEmployeeId,
    assigneeName: row.assigneeName,
    assigneeHasAccount: row.assigneeHasAccount,
    assignmentId: row.assignmentId,
    workUnitId: row.workUnitId,
    plannedVolume: row.plannedVolume,
    dueAt: row.dueAt,
    submittedAt: row.submittedAt,
    acceptedAt: row.acceptedAt,
    cancelledAt: row.cancelledAt,
    cancelReason: row.cancelReason,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    context: {
      type: row.projectId ? 'project' : 'deal',
      id: row.parent.id,
      title: row.parent.name,
      linked: projectLinked(access, row.parent),
    },
    acceptance: row.acceptance && presentAcceptance(row.acceptance),
  };
}
/** Дни события на целый день включительно — так их показывают и вводят. */
function eventDays(row: EventRecord) {
  if (!row.allDay || !row.endsAt) return { startsOn: null, endsOn: null };
  return {
    startsOn: toBusinessDate(row.startsAt),
    endsOn: addDays(toBusinessDate(row.endsAt), -1),
  };
}
export function presentEvent(access: AccessContext, row: EventRecord) {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    status: row.status,
    projectId: row.projectId,
    projectName: row.projectId ? row.parent.name : null,
    projectLinked: projectLinked(access, row.parent),
    dealId: row.dealId,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    allDay: row.allDay,
    ...eventDays(row),
    locationOrUrl: row.locationOrUrl,
    taskId: row.taskId,
    approverUserId: row.approverUserId,
    approvedById: row.approvedById,
    approvedAt: row.approvedAt,
    cancelReason: row.cancelReason,
    version: row.version,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    participants: row.participants.map((p) => ({
      id: p.id,
      userId: p.userId,
      employeeId: p.employeeId,
      contactId: p.contactId,
      name: p.name,
    })),
  };
}
export function presentChannel(row: ChannelRecord) {
  return {
    id: row.id,
    projectId: row.projectId,
    dealId: row.dealId,
    provider: row.provider,
    externalId: row.externalId,
    url: row.url,
    version: row.version,
  };
}
