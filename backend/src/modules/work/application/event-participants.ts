import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { WorkDirectory } from '../../directory';
import {
  assertEventParticipant,
  type ParticipantFields,
} from '../domain/event-policy';
import { EventRepository } from './event.repository';
import type { WorkParent } from './work-parent';
@Injectable()
export class EventParticipants {
  constructor(
    private readonly directory: WorkDirectory,
    private readonly events: EventRepository,
  ) {}
  async validate(
    access: AccessContext,
    parent: WorkParent,
    fields: ParticipantFields,
  ) {
    assertEventParticipant(fields);
    if (!parent.projectId) throw new DomainError('WORK_BINDING_INVALID');
    // Кто ведёт стратсессии во всех проектах, приглашает и тех, кто не в команде
    const management = access.allows(
      P.STRATEGY_SESSION_WRITE,
      parent.directionId,
      {},
    );
    if (fields.userId)
      await this.directory.participantUser(
        fields.userId,
        parent.projectId,
        management,
        access,
      );
    if (fields.employeeId) {
      const employee = await this.directory.employee(
        access,
        fields.employeeId,
        parent.projectId,
      );
      if (!employee.active || (!management && !employee.projectMember))
        throw new DomainError('EVENT_PARTICIPANT_INVALID');
    }
    if (fields.contactId)
      await this.events.contact(parent.clientId, fields.contactId);
  }
}
