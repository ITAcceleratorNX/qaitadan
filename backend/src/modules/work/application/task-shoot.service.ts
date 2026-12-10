import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { WorkDirectory } from '../../directory';
import { ProjectWorkFacade } from '../../projects';
import {
  assertEventOpen,
  eventTiming,
  type EventTiming,
  type ParticipantFields,
} from '../domain/event-policy';
import { EventParticipants } from './event-participants';
import { EventRepository } from './event.repository';
import { eventSnapshot } from './event-snapshot';
import type { EventRecord, ScheduleEvent } from './event.types';
import { assertOwnTask } from './task-executor';
import { TaskLocks } from './task-locks';
import { assertTaskReviewer } from './task-reviewer';
import type { TaskRecord } from './task.types';
import { WorkParents, type WorkParent } from './work-parent';

const OPEN = new Set(['ASSIGNED', 'IN_PROGRESS', 'REWORK', 'ON_REVIEW']);

export interface ShootCommand extends ScheduleEvent {
  /** Версия выезда; при первом назначении не передаётся */
  readonly version?: number;
  /** Кто согласует; по умолчанию — прежний согласующий или SMM проекта */
  readonly approverUserId?: string;
}

/**
 * Выезд задачи (ADR-28 D7): событие календаря «Выезд», одно на задачу. Назначают и
 * переносят постановщик или исполнитель; перенос и смена согласующего сбрасывают
 * согласование. Согласует только согласующий. Участники — постановщик, исполнитель и
 * согласующий: выезд сразу виден в их календаре.
 */
@Injectable()
export class TaskShootService {
  constructor(
    private readonly locks: TaskLocks,
    private readonly parents: WorkParents,
    private readonly events: EventRepository,
    private readonly people: EventParticipants,
    private readonly directory: WorkDirectory,
    private readonly projects: ProjectWorkFacade,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  schedule(access: AccessContext, taskId: string, cmd: ShootCommand) {
    return this.locks.run(access, taskId, async (task, parent) => {
      await this.authorize(access, task);
      if (!task.projectId || !OPEN.has(task.status))
        throw new DomainError('SHOOT_PROJECT_REQUIRED');
      const timing = eventTiming(cmd);
      if (!timing) throw new DomainError('EVENT_DATES_INVALID');
      const existing = await this.events.shootOf(task.id);
      if (existing) assertEventOpen(existing.status as EventRecord['status']);
      const people: ParticipantFields[] = [
        { userId: task.assignerUserId },
        { employeeId: task.assigneeEmployeeId },
      ];
      // Новый исполнитель после переназначения видит выезд, ещё не прочитав его
      if (existing)
        for (const person of people)
          await this.events.ensure(existing.id, existing.clientId, person);
      const before = existing
        ? await this.events.get(access, existing.id)
        : null;
      const approver = await this.approver(access, parent, task, cmd, before);
      const after = before
        ? await this.reschedule(access, before, cmd, timing, approver, parent)
        : await this.events.create(
            access,
            parent,
            {
              title: cmd.title,
              locationOrUrl: cmd.locationOrUrl,
              projectId: task.projectId,
              participants: uniquePeople([...people, { userId: approver }]),
              shoot: { taskId: task.id, approverUserId: approver },
            },
            timing,
          );
      await this.record(before, after);
      return after;
    });
  }

  /** Отмена с причиной: выезд остаётся в истории, задаче можно назначить новый. */
  cancel(
    access: AccessContext,
    taskId: string,
    version: number,
    reason: string,
  ) {
    return this.locks.run(access, taskId, async (task) => {
      await this.authorize(access, task);
      if (!reason.trim()) throw new DomainError('TASK_REASON_REQUIRED');
      const existing = await this.events.shootOf(task.id);
      if (!existing) throw new DomainError('NOT_FOUND');
      const before = await this.events.byId(existing.id);
      if (before.version !== version)
        throw new DomainError('CONCURRENT_MODIFICATION');
      const after = await this.events.cancelShoot(
        existing.id,
        reason,
        access.userId,
      );
      await this.record(before, after);
      return after;
    });
  }

  /**
   * Отмена задачи снимает её действующий выезд: календарь не зовёт на съёмку закрытой
   * работы. Вызывается в транзакции отмены, право на задачу уже проверено.
   */
  async closeWithTask(taskId: string, reason: string, actorId: string) {
    const existing = await this.events.shootOf(taskId);
    if (!existing) return;
    const before = await this.events.byId(existing.id);
    const after = await this.events.cancelShoot(existing.id, reason, actorId);
    await this.record(before, after);
  }

  approve(access: AccessContext, id: string, version: number) {
    return this.run(access, id, async (before) => {
      if (before.approverUserId !== access.userId)
        throw new DomainError('SHOOT_APPROVE_FORBIDDEN');
      if (before.version !== version)
        throw new DomainError('CONCURRENT_MODIFICATION');
      assertEventOpen(before.status);
      const after = await this.events.change(access, id, version, {
        status: 'CONFIRMED',
        approvedById: access.userId,
        approvedAt: this.clock.now(),
      });
      await this.record(before, after);
      return after;
    });
  }

  private async reschedule(
    access: AccessContext,
    before: EventRecord,
    cmd: ShootCommand,
    timing: EventTiming,
    approver: string,
    parent: WorkParent,
  ) {
    if (cmd.version === undefined || cmd.version !== before.version)
      throw new DomainError('CONCURRENT_MODIFICATION');
    const location = cmd.locationOrUrl ?? null;
    const changed =
      timing.allDay !== before.allDay ||
      Date.parse(timing.startsAt) !== before.startsAt.getTime() ||
      (timing.endsAt ? Date.parse(timing.endsAt) : null) !==
        (before.endsAt?.getTime() ?? null) ||
      location !== before.locationOrUrl ||
      approver !== before.approverUserId;
    if (approver !== before.approverUserId)
      await this.events.ensure(before.id, parent.clientId, {
        userId: approver,
      });
    return this.events.change(access, before.id, before.version, {
      title: cmd.title,
      locationOrUrl: location,
      approverUserId: approver,
      ...timing,
      ...(changed
        ? { status: 'PLANNED' as const, approvedById: null, approvedAt: null }
        : {}),
    });
  }

  /** Названный согласующий, прежний или SMM проекта; должен быть в команде проекта. */
  private async approver(
    access: AccessContext,
    parent: WorkParent,
    task: TaskRecord,
    cmd: ShootCommand,
    before: EventRecord | null,
  ) {
    const projectId = task.projectId ?? '';
    const chosen =
      cmd.approverUserId ??
      before?.approverUserId ??
      (await this.projects.shootApprover(projectId, this.clock.now()));
    if (!chosen) throw new DomainError('SHOOT_APPROVER_REQUIRED');
    if (chosen !== before?.approverUserId)
      await this.people.validate(access, parent, { userId: chosen });
    return chosen;
  }

  /** Постановщик с правом принимать задачи или действующий исполнитель задачи. */
  private async authorize(access: AccessContext, task: TaskRecord) {
    if (task.assignerUserId === access.userId && access.can(P.TASK_REVIEW)) {
      assertTaskReviewer(access, task);
      return;
    }
    if (!access.can(P.TASK_EXECUTE)) throw new DomainError('SHOOT_FORBIDDEN');
    await assertOwnTask(this.directory, access, task).catch((e: unknown) => {
      throw e instanceof DomainError ? new DomainError('SHOOT_FORBIDDEN') : e;
    });
  }

  private async run<T>(
    access: AccessContext,
    id: string,
    handler: (event: EventRecord) => Promise<T>,
  ) {
    const ref = await this.events.get(access, id);
    if (ref.type !== 'SHOOT') throw new DomainError('SHOOT_APPROVE_FORBIDDEN');
    return this.parents.withChild(
      access,
      ref.parent,
      { kind: 'event', id },
      async () => handler(await this.events.get(access, id)),
    );
  }

  private record(before: EventRecord | null, after: EventRecord) {
    return this.audit.recordChange({
      entityType: 'Event',
      entityId: after.id,
      before: before && eventSnapshot(before),
      after: eventSnapshot(after),
    });
  }
}

function uniquePeople(people: ParticipantFields[]) {
  const seen = new Set<string>();
  return people.filter((p) => {
    const key = `${p.userId ?? ''}|${p.employeeId ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
