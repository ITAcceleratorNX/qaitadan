import type { AccessContext } from '../../../access/policy';
import type { Page } from '../../../platform/http/page';
import type { EventTiming, ParticipantFields } from '../domain/event-policy';
import type { WorkParent } from './work-parent';
import type {
  EventRecord,
  EventFilter,
  NewEvent,
  EventMutation,
} from './event.types';
export abstract class EventRepository {
  abstract get(access: AccessContext, id: string): Promise<EventRecord>;
  abstract list(
    access: AccessContext,
    filter: EventFilter,
  ): Promise<Page<EventRecord>>;
  abstract create(
    access: AccessContext,
    parent: WorkParent,
    fields: NewEvent,
    timing: EventTiming,
  ): Promise<EventRecord>;
  abstract change(
    access: AccessContext,
    id: string,
    version: number,
    fields: EventMutation,
  ): Promise<EventRecord>;
  abstract add(
    id: string,
    clientId: string,
    fields: ParticipantFields,
  ): Promise<void>;
  abstract remove(id: string, participantId: string): Promise<void>;
  abstract contact(clientId: string, id: string): Promise<void>;
  /** Событие без проверки области: только под блокировкой задачи, когда право уже проверено. */
  abstract byId(id: string): Promise<EventRecord>;
  /** Отменяет выезд без проверки области: вслед за отменой его задачи. */
  abstract cancelShoot(
    id: string,
    reason: string,
    actorId: string,
  ): Promise<EventRecord>;
  /** Действующий выезд задачи без проверки области: под блокировкой задачи (D7). */
  abstract shootOf(
    taskId: string,
  ): Promise<{ id: string; status: string; clientId: string } | null>;
  /** Добавляет участника, если его ещё нет. */
  abstract ensure(
    id: string,
    clientId: string,
    fields: ParticipantFields,
  ): Promise<void>;
}
