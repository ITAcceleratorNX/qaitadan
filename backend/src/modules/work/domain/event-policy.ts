import { DomainError } from '../../../platform/errors/domain-error';
import {
  addDays,
  businessDayStart,
  type BusinessDate,
} from '../../../platform/time/business-date';
export type EventStatus = 'PLANNED' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
export type ChannelProvider = 'TELEGRAM' | 'WHATSAPP' | 'OTHER';
export function assertEventDates(
  startsAt: string,
  endsAt: string | null | undefined,
) {
  if (endsAt && Date.parse(endsAt) < Date.parse(startsAt))
    throw new DomainError('EVENT_DATES_INVALID');
}
export function assertStrategySession(
  required: boolean,
  everywhere: boolean,
  marketer: boolean,
) {
  if (!required) throw new DomainError('STRATEGY_SESSION_NOT_REQUIRED');
  if (!everywhere && !marketer)
    throw new DomainError('STRATEGY_SESSION_FORBIDDEN');
}
export function assertEventOpen(status: EventStatus) {
  if (status === 'COMPLETED' || status === 'CANCELLED')
    throw new DomainError('EVENT_CLOSED');
}
export function assertEventCompletion(status: EventStatus) {
  if (status !== 'CONFIRMED') throw new DomainError('EVENT_APPROVAL_REQUIRED');
}
export interface ParticipantFields {
  readonly userId?: string | null;
  readonly employeeId?: string | null;
  readonly contactId?: string | null;
}
export function assertEventParticipant(fields: ParticipantFields) {
  if (
    [fields.userId, fields.employeeId, fields.contactId].filter(Boolean)
      .length !== 1
  )
    throw new DomainError('EVENT_PARTICIPANT_INVALID');
}
export function assertChannel(fields: {
  externalId?: string | null;
  url?: string | null;
}) {
  if (!fields.externalId?.trim() && !fields.url?.trim())
    throw new DomainError('CHANNEL_ADDRESS_REQUIRED');
}

/** Время события: точное (`startsAt`/`endsAt`) или дни целиком (`startsOn`/`endsOn`). */
export interface EventTimingFields {
  readonly allDay?: boolean;
  readonly startsAt?: string;
  readonly endsAt?: string | null;
  readonly startsOn?: BusinessDate;
  readonly endsOn?: BusinessDate | null;
}
export interface EventTiming {
  readonly allDay: boolean;
  readonly startsAt: string;
  readonly endsAt: string | null;
}
/**
 * Приводит запрос к колонкам (ADR-27 D9). Событие на целый день хранится как полночь
 * первого дня в поясе бизнеса и полночь после последнего (конец не входит). Два способа
 * сразу — ошибка: иначе непонятно, какой из них имел в виду пользователь.
 * Возвращает null, если время не передано (правка без переноса).
 */
export function eventTiming(fields: EventTimingFields): EventTiming | null {
  const exact = fields.startsAt !== undefined || fields.endsAt !== undefined;
  const days = fields.startsOn !== undefined || fields.endsOn !== undefined;
  if (exact && days) throw new DomainError('EVENT_DATES_INVALID');
  if (fields.allDay === true || days) {
    if (fields.allDay === false || !fields.startsOn)
      throw new DomainError('EVENT_DATES_INVALID');
    const last = fields.endsOn ?? fields.startsOn;
    if (last < fields.startsOn) throw new DomainError('EVENT_DATES_INVALID');
    return {
      allDay: true,
      startsAt: businessDayStart(fields.startsOn).toISOString(),
      endsAt: businessDayStart(addDays(last, 1)).toISOString(),
    };
  }
  if (!exact) {
    if (fields.allDay === false) throw new DomainError('EVENT_DATES_INVALID');
    return null;
  }
  if (!fields.startsAt) throw new DomainError('EVENT_DATES_INVALID');
  assertEventDates(fields.startsAt, fields.endsAt);
  return {
    allDay: false,
    startsAt: fields.startsAt,
    endsAt: fields.endsAt ?? null,
  };
}
