import { Injectable } from '@nestjs/common';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { Clock } from '../../../../platform/time/clock';
import {
  type StatementEvent,
  type StatementHead,
  StatementStore,
} from './statement-store';

/** Смена статуса, запись истории и журнала — всегда вместе и одной транзакцией. */
@Injectable()
export class StatementDecisions {
  constructor(
    private readonly store: StatementStore,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  async record(
    statement: StatementHead,
    {
      action,
      to,
      reason,
      actorId,
    }: Pick<StatementEvent, 'action' | 'to' | 'reason' | 'actorId'>,
  ): Promise<void> {
    const { id, revision, status: from } = statement;
    const at = this.clock.now();
    await this.store.changeStatus(id, { to, actorId, at });
    await this.store.addEvent({
      statementId: id,
      revision,
      action,
      from,
      to,
      reason,
      actorId,
      at,
    });
    await this.audit.record({
      action: 'STATUS_CHANGE',
      entityType: 'PayrollStatement',
      entityId: id,
      changes: {
        status: { from, to },
        revision: { from: revision, to: revision },
      },
      ...(reason ? { reason } : {}),
    });
  }
}
