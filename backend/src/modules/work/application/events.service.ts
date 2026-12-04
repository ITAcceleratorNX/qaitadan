import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { Clock } from '../../../platform/time/clock';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  assertEventOpen,
  assertEventDates,
  assertEventCompletion,
  assertStrategySession,
  type ParticipantFields,
} from '../domain/event-policy';
import { EventRepository } from './event.repository';
import { EventParticipants } from './event-participants';
import { WorkParents, type WorkParent } from './work-parent';
import type { EventRecord, NewEvent, ScheduleEvent } from './event.types';
/** Лишь стратсессии: остальные виды закрыты по допущению §19.2 №16. */
@Injectable()
export class EventsService {
  constructor(
    private readonly parents: WorkParents,
    private readonly events: EventRepository,
    private readonly people: EventParticipants,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}
  create(access: AccessContext, fields: NewEvent) {
    return this.parents.withParent(
      access,
      { projectId: fields.projectId },
      P.STRATEGY_SESSION_WRITE,
      async (parent) => {
        this.authorize(access, parent);
        assertEventDates(fields.startsAt, fields.endsAt);
        if (['COMPLETED', 'TERMINATED'].includes(parent.status))
          throw new DomainError('PROJECT_CLOSED');
        for (const person of fields.participants ?? [])
          await this.people.validate(access, parent, person);
        const event = await this.events.create(access, parent, fields);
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
  private revisedSchedule(before: EventRecord, fields: Partial<ScheduleEvent>) {
    const starts = fields.startsAt ?? before.startsAt.toISOString();
    const ends =
      fields.endsAt === undefined
        ? before.endsAt?.toISOString()
        : fields.endsAt;
    assertEventDates(starts, ends);
    const changed =
      Date.parse(starts) !== before.startsAt.getTime() ||
      (ends ? Date.parse(ends) : null) !== (before.endsAt?.getTime() ?? null) ||
      (fields.locationOrUrl !== undefined &&
        fields.locationOrUrl !== before.locationOrUrl);
    return {
      ...fields,
      ...(changed
        ? { status: 'PLANNED' as const, approvedById: null, approvedAt: null }
        : {}),
    };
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
