import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { Clock } from '../../../platform/time/clock';
import { DomainError } from '../../../platform/errors/domain-error';
import { addDays, toBusinessDate } from '../../../platform/time/business-date';
import { WorkDirectory } from '../../directory';
import { ProjectWorkFacade } from '../../projects';
import {
  assertEventOpen,
  assertEventCompletion,
  assertStrategySession,
  eventTiming,
  type EventTimingFields,
  type ParticipantFields,
} from '../domain/event-policy';
import { EventRepository } from './event.repository';
import { EventParticipants } from './event-participants';
import { WorkParents, type WorkParent } from './work-parent';
import type {
  EventMutation,
  EventRecord,
  NewEvent,
  ScheduleEvent,
} from './event.types';
/**
 * Лишь стратсессии: остальные виды закрыты по допущению §19.2 №16. Событие связано с
 * пунктом «Стратсессия» проекта (ADR-27 D8): у пункта одно открытое событие.
 */
@Injectable()
export class EventsService {
  constructor(
    private readonly parents: WorkParents,
    private readonly events: EventRepository,
    private readonly people: EventParticipants,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
    private readonly projects: ProjectWorkFacade,
    private readonly directory: WorkDirectory,
  ) {}
  create(access: AccessContext, fields: NewEvent) {
    return this.parents.withParent(
      access,
      { projectId: fields.projectId },
      P.STRATEGY_SESSION_WRITE,
      async (parent) => {
        this.authorize(access, parent);
        const timing = eventTiming(fields);
        if (!timing) throw new DomainError('EVENT_DATES_INVALID');
        if (['COMPLETED', 'TERMINATED'].includes(parent.status))
          throw new DomainError('PROJECT_CLOSED');
        const projectId = requiredProject(parent.projectId);
        const session = await this.projects.strategySession(projectId);
        if (!session) throw new DomainError('STRATEGY_SESSION_OWNER_REQUIRED');
        if (session.eventId) throw new DomainError('STRATEGY_SESSION_EXISTS');
        // Не указали участников — организатор и согласующие (решение ПМ В5)
        const participants =
          fields.participants ??
          (await this.defaultParticipants(parent, session.ownerUserId));
        for (const person of participants)
          await this.people.validate(access, parent, person);
        const event = await this.events.create(
          access,
          parent,
          { ...fields, participants },
          timing,
        );
        await this.projects.attachStrategyEvent(projectId, event.id);
        await this.record(null, event);
        return event;
      },
    );
  }
  schedule(
    access: AccessContext,
    id: string,
    version: number,
    fields: Partial<ScheduleEvent>,
  ) {
    return this.run(access, id, version, async (before) => {
      const revised = this.revisedSchedule(before, fields);
      const after = await this.events.change(access, id, version, revised);
      await this.record(before, after);
      return after;
    });
  }
  approve(access: AccessContext, id: string, version: number) {
    return this.run(access, id, version, async (before) => {
      const after = await this.events.change(access, id, version, {
        status: 'CONFIRMED',
        approvedById: access.userId,
        approvedAt: this.clock.now(),
      });
      await this.record(before, after);
      return after;
    });
  }
  close(
    access: AccessContext,
    id: string,
    version: number,
    status: 'COMPLETED' | 'CANCELLED',
    reason?: string,
  ) {
    return this.run(access, id, version, async (before) => {
      if (status === 'COMPLETED') assertEventCompletion(before.status);
      if (status === 'CANCELLED' && !reason?.trim())
        throw new DomainError('TASK_REASON_REQUIRED');
      const after = await this.events.change(access, id, version, {
        status,
        ...(reason ? { cancelReason: reason } : {}),
      });
      const projectId = requiredProject(before.projectId);
      if (status === 'COMPLETED')
        await this.projects.markStrategyHeld(projectId, id, access.userId);
      else await this.projects.releaseStrategyEvent(projectId, id);
      await this.record(before, after);
      return after;
    });
  }
  participant(
    access: AccessContext,
    id: string,
    version: number,
    person: ParticipantFields | string,
  ) {
    return this.run(access, id, version, async (before, parent) => {
      if (typeof person !== 'string')
        await this.people.validate(access, parent, person);
      await this.events.change(access, id, version, {});
      if (typeof person === 'string') await this.events.remove(id, person);
      else await this.events.add(id, parent.clientId, person);
      const after = await this.events.get(access, id);
      await this.record(before, after);
      return after;
    });
  }
  private async run<T>(
    access: AccessContext,
    id: string,
    version: number,
    run: (event: EventRecord, parent: WorkParent) => Promise<T>,
  ) {
    const ref = await this.events.get(access, id);
    return this.parents.withChild(
      access,
      ref.parent,
      { kind: 'event', id },
      async (parent) => {
        this.authorize(access, parent);
        const before = await this.events.get(access, id);
        if (before.type !== 'STRATEGY_SESSION')
          throw new DomainError('STRATEGY_SESSION_FORBIDDEN');
        if (before.version !== version)
          throw new DomainError('CONCURRENT_MODIFICATION');
        assertEventOpen(before.status);
        return run(before, parent);
      },
    );
  }
  /**
   * Перенос: новое время по тем же правилам, что при создании. Изменение времени или места
   * сбрасывает согласование, перенос того же события дубля не создаёт.
   */
  private revisedSchedule(
    before: EventRecord,
    fields: Partial<ScheduleEvent>,
  ): EventMutation {
    const timing = eventTiming(completeTiming(before, fields));
    const changed =
      (timing !== null &&
        (timing.allDay !== before.allDay ||
          Date.parse(timing.startsAt) !== before.startsAt.getTime() ||
          (timing.endsAt ? Date.parse(timing.endsAt) : null) !==
            (before.endsAt?.getTime() ?? null))) ||
      (fields.locationOrUrl !== undefined &&
        fields.locationOrUrl !== before.locationOrUrl);
    return {
      title: fields.title,
      locationOrUrl: fields.locationOrUrl,
      ...(timing ?? {}),
      ...(changed
        ? { status: 'PLANNED' as const, approvedById: null, approvedAt: null }
        : {}),
    };
  }
  private async defaultParticipants(
    parent: WorkParent,
    ownerUserId: string,
  ): Promise<ParticipantFields[]> {
    const approvers = parent.directionId
      ? await this.directory.strategyApprovers(parent.directionId)
      : [];
    return [...new Set([ownerUserId, ...approvers])].map((userId) => ({
      userId,
    }));
  }
  private authorize(access: AccessContext, parent: WorkParent) {
    assertStrategySession(
      parent.requiresStrategySession,
      // Стратсессии во всех проектах направления, а не только в своих
      access.allows(P.STRATEGY_SESSION_WRITE, parent.directionId, {}),
      parent.actorProjectRoles.includes('OPERATIONS_MARKETER') &&
        access.allows(P.STRATEGY_SESSION_WRITE, parent.directionId, {
          ASSIGNED: parent.actorMember,
        }),
    );
  }
  private record(before: EventRecord | null, after: EventRecord) {
    const snapshot = (e: EventRecord) => ({
      title: e.title,
      status: e.status,
      projectId: e.projectId,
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
    });
    return this.audit.recordChange({
      entityType: 'Event',
      entityId: after.id,
      before: before && snapshot(before),
      after: snapshot(after),
    });
  }
}

function requiredProject(projectId: string | null): string {
  if (!projectId) throw new DomainError('WORK_BINDING_INVALID');
  return projectId;
}

/** Недостающие поля переноса берутся из события, если способ времени тот же. */
function completeTiming(
  before: EventRecord,
  fields: Partial<ScheduleEvent>,
): EventTimingFields {
  const days =
    fields.allDay === true ||
    fields.startsOn !== undefined ||
    fields.endsOn !== undefined;
  const exact = fields.startsAt !== undefined || fields.endsAt !== undefined;
  if (days && !exact) {
    const sameWay = before.allDay && before.endsAt;
    return {
      allDay: fields.allDay,
      startsOn:
        fields.startsOn ??
        (sameWay ? toBusinessDate(before.startsAt) : undefined),
      endsOn:
        fields.endsOn !== undefined || fields.startsOn !== undefined || !sameWay
          ? fields.endsOn
          : addDays(toBusinessDate(sameWay), -1),
    };
  }
  if (exact && !days)
    return {
      allDay: fields.allDay,
      startsAt:
        fields.startsAt ??
        (before.allDay ? undefined : before.startsAt.toISOString()),
      endsAt:
        fields.endsAt !== undefined
          ? fields.endsAt
          : before.allDay
            ? null
            : (before.endsAt?.toISOString() ?? null),
    };
  // allDay: false без нового времени у события и так не на целый день — переноса нет
  if (fields.allDay === false && !before.allDay && !days && !exact) return {};
  return fields;
}
