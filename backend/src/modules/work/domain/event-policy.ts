import { DomainError } from '../../../platform/errors/domain-error';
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
