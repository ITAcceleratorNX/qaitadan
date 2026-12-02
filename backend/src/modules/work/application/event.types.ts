import type { PageRequest } from '../../../platform/http/page';
import type { EventStatus, ParticipantFields } from '../domain/event-policy';
import type { WorkParent } from './work-parent';
export interface ScheduleEvent {
  readonly title: string;
  readonly startsAt: string;
  readonly endsAt?: string | null;
  readonly locationOrUrl?: string | null;
}
export interface NewEvent extends ScheduleEvent {
  readonly projectId: string;
  readonly participants?: readonly ParticipantFields[];
}
export interface EventFilter extends PageRequest {
  readonly projectId?: string;
  readonly directionId?: string;
  readonly from?: string;
  readonly to?: string;
  readonly q?: string;
  readonly status?: EventStatus;
}
export interface EventPerson {
  readonly id: string;
  readonly userId: string | null;
  readonly employeeId: string | null;
  readonly contactId: string | null;
}
export interface EventRecord extends Omit<
  ScheduleEvent,
  'startsAt' | 'endsAt'
> {
  readonly id: string;
  readonly type:
    'MEETING' | 'CALL' | 'STRATEGY_SESSION' | 'REPORT_CALL' | 'OTHER';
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
  readonly locationOrUrl?: string | null;
  readonly status?: EventStatus;
  readonly approvedById?: string | null;
  readonly approvedAt?: Date | null;
  readonly cancelReason?: string;
}
