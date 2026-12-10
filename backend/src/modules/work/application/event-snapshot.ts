import type { EventRecord } from './event.types';

/** Поля события в журнале: участники — только идентификаторы (§12.4 плана). */
export function eventSnapshot(e: EventRecord) {
  return {
    title: e.title,
    type: e.type,
    status: e.status,
    projectId: e.projectId,
    taskId: e.taskId,
    approverUserId: e.approverUserId,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    locationOrUrl: e.locationOrUrl,
    approvedById: e.approvedById,
    approvedAt: e.approvedAt,
    cancelReason: e.cancelReason,
    participants: e.participants.map((p) => ({
      id: p.id,
      userId: p.userId,
      employeeId: p.employeeId,
      contactId: p.contactId,
    })),
  };
}
