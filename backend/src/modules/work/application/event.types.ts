import type { PageRequest } from '../../../platform/http/page';
import type {
  EventStatus,
  EventTimingFields,
  ParticipantFields,
} from '../domain/event-policy';
import type { WorkParent } from './work-parent';
/** Время — точное или дни целиком (`eventTiming()`, ADR-27 D9). */
export interface ScheduleEvent extends EventTimingFields {
  readonly title: string;
  readonly locationOrUrl?: string | null;
}
export interface NewEvent extends ScheduleEvent {
  readonly projectId: string;
  readonly participants?: readonly ParticipantFields[];
  /** Выезд задачи (ADR-28 D7): задача и согласующий; у стратсессии их нет */
  readonly shoot?: { readonly taskId: string; readonly approverUserId: string };
}
export interface EventFilter extends PageRequest {
  readonly projectId?: string;
  readonly taskId?: string;
  readonly directionId?: string;
  readonly from?: string;
  readonly to?: string;
  readonly q?: string;
  readonly status?: EventStatus;
  /** me — где текущий пользователь или его карточка сотрудника участвует */
  readonly participant?: 'me';
}
export interface EventPerson {
  readonly id: string;
  readonly userId: string | null;
  readonly employeeId: string | null;
  readonly contactId: string | null;
  /** Имя сотрудника или пользователя; у контакта клиента — null */
  readonly name: string | null;
}
export interface EventRecord {
  readonly title: string;
  readonly locationOrUrl: string | null;
  readonly allDay: boolean;
  readonly id: string;
  readonly type:
    'MEETING' | 'CALL' | 'STRATEGY_SESSION' | 'REPORT_CALL' | 'OTHER' | 'SHOOT';
  /** Задача выезда; у остальных событий — null */
  readonly taskId: string | null;
  /** Кто согласует выезд; у остальных событий — null */
  readonly approverUserId: string | null;
  readonly status: EventStatus;
  readonly projectId: string | null;
  readonly dealId: string | null;
  readonly clientId: string;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly createdById: string;
  readonly approvedById: string | null;
  readonly approvedAt: Date | null;
  readonly cancelReason: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly parent: WorkParent;
  readonly participants: readonly EventPerson[];
}
export interface EventMutation {
  readonly title?: string;
  readonly startsAt?: string;
  readonly endsAt?: string | null;
  readonly allDay?: boolean;
  readonly locationOrUrl?: string | null;
  readonly status?: EventStatus;
  readonly approvedById?: string | null;
  readonly approvedAt?: Date | null;
  readonly cancelReason?: string;
  readonly approverUserId?: string;
}
